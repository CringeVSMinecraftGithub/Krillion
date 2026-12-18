import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocketServer } from 'ws';
import { getSessionToken, isAllowedAuthOrigin } from './api/_http.ts';
import adminHandler from './api/admin.ts';
import authHandler from './api/auth.ts';
import avatarHandler from './api/avatar.ts';
import practiceHandler from './api/practice.ts';
import socialHandler from './api/social.ts';
import { germanDict } from './server/germanDictionary.ts';
import { ALL_PROMPTS_COUNT, warmupPromptVocabulary } from './server/promptBank.ts';
import { RATE_LIMIT_ERROR_MESSAGE, checkRateLimit, getClientIp } from './server/rateLimit.ts';
import { RoomManager } from './server/roomManager.ts';
import {
  StorageUnavailableError,
  deletePresetAsync,
  getLeaderboardAsync,
  getPlayerStatsAsync,
  getRecentMatchesAsync,
  getStorageModeLabel,
  listSavedPresetsAsync,
  savePresetAsync,
} from './server/storage.ts';
import type { RoomSettings } from './src/shared/types.ts';

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.use((req, res, next) => {
    const isAuthRoute =
      req.path === '/api/auth' ||
      req.path.startsWith('/api/auth/') ||
      req.path === '/api/social' ||
      req.path.startsWith('/api/social/') ||
      req.path === '/api/admin' ||
      req.path.startsWith('/api/admin/');
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    const allowed = Boolean(origin && isAllowedAuthOrigin(req, origin));
    if (isAuthRoute) {
      if (allowed) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
      }
    } else if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    } else {
      res.setHeader('Access-Control-Allow-Origin', origin || '*');
    }
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const handleRouteError = (res: express.Response, err: unknown) => {
    if (err instanceof StorageUnavailableError) {
      res.status(503).json({
        transient: true,
        error: 'Speicher kurz nicht erreichbar – verbinde erneut...',
      });
      return;
    }
    res.status(500).json({
      transient: true,
      error: 'Serverfehler – bitte kurz warten.',
    });
  };

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = (request.url ?? '').split('?')[0];
    if (pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });
  const roomManager = new RoomManager();

  const missedPongs = new WeakMap<object, number>();

  wss.on('connection', (ws) => {
    missedPongs.set(ws, 0);
    ws.on('pong', () => {
      missedPongs.set(ws, 0);
    });
    roomManager.handleConnection(ws);
  });

  const heartbeatInterval = setInterval(() => {
    for (const client of wss.clients) {
      const missed = missedPongs.get(client) ?? 0;
      if (missed >= 3) {
        client.terminate();
        continue;
      }
      missedPongs.set(client, missed + 1);
      try {
        client.ping();
      } catch {}
    }
  }, 25_000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
    roomManager.dispose();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mode: 'websocket+http',
      storage: getStorageModeLabel(),
      promptsCount: ALL_PROMPTS_COUNT,
      aiSemanticEnabled: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
    });
  });

  app.all('/api/auth', async (req, res) => {
    await authHandler(req as unknown as Parameters<typeof authHandler>[0], res);
  });

  app.all('/api/social', async (req, res) => {
    await socialHandler(req as unknown as Parameters<typeof socialHandler>[0], res);
  });

  app.all('/api/admin', async (req, res) => {
    await adminHandler(req as unknown as Parameters<typeof adminHandler>[0], res);
  });

  app.get('/api/avatar', async (req, res) => {
    await avatarHandler(req as unknown as Parameters<typeof avatarHandler>[0], res);
  });

  app.head('/api/avatar', async (req, res) => {
    await avatarHandler(req as unknown as Parameters<typeof avatarHandler>[0], res);
  });

  app.all('/api/practice', async (req, res) => {
    await practiceHandler(req as unknown as Parameters<typeof practiceHandler>[0], res);
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: roomManager.getPublicRooms() });
  });

  app.get('/api/leaderboard', async (_req, res) => {
    try {
      const [players, recentMatches] = await Promise.all([
        getLeaderboardAsync(25),
        getRecentMatchesAsync(15),
      ]);
      res.json({ players, recentMatches });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/stats/:playerKey', async (req, res) => {
    try {
      const key = String(req.params.playerKey || '').trim();
      if (!key) {
        res.status(400).json({ error: 'Ungültiger Spieler-Schlüssel.' });
        return;
      }
      res.json({ stats: await getPlayerStatsAsync(key) });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/presets', async (_req, res) => {
    try {
      res.json({ presets: await listSavedPresetsAsync() });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/presets', async (req, res) => {
    try {
      const { name, settings } = req.body ?? {};
      if (!name || typeof name !== 'string' || !settings || typeof settings !== 'object') {
        res.status(400).json({ error: 'Name und Einstellungen sind erforderlich.' });
        return;
      }
      const created = await savePresetAsync(name, settings);
      res.json({ preset: created });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/presets/:id', async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: 'Ungültige Preset-ID.' });
        return;
      }
      await deletePresetAsync(id);
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  const parseNonNegInt = (raw: unknown): number => {
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  };

  const gamePostLimits: Record<string, { max: number; windowMs: number }> = {
    create_room: { max: 12, windowMs: 60_000 },
    join_room: { max: 30, windowMs: 60_000 },
    submit_word: { max: 90, windowMs: 60_000 },
  };

  app.post('/api/spellcheck-preview', (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`spellcheck:${ip}`, 40, 60_000)) {
      res.status(429).json({ error: RATE_LIMIT_ERROR_MESSAGE });
      return;
    }
    const word = String(req.body?.word ?? '').trim();
    const customWords = Array.isArray(req.body?.customWords)
      ? req.body.customWords.map((w: unknown) => String(w))
      : [];
    warmupPromptVocabulary();
    const analysis = germanDict.analyzeWord(word, customWords);
    res.json({ analysis });
  });

  // Unified HTTP endpoints sharing live RoomManager state with WebSocket clients
  app.get('/api/game', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const code = String(req.query.code || '').trim().toUpperCase();
      const playerId = String(req.query.playerId || '').trim();
      if (!code || !playerId) {
        res.status(400).json({ error: 'code und playerId erforderlich.' });
        return;
      }
      const result = await roomManager.getRoomStateHttp(code, playerId);
      if (result.expired) {
        res.status(404).json({ expired: true, error: result.reason || 'Raum existiert nicht mehr.' });
        return;
      }
      if (result.kicked) {
        res.json({ kicked: true, reason: result.reason || 'Du bist nicht mehr im Raum.' });
        return;
      }
      const sinceVersion = parseNonNegInt(req.query.sinceVersion);
      const typingAt = parseNonNegInt(req.query.typingAt);
      const state = result.state;
      if (state && sinceVersion > 0 && state.stateVersion && state.stateVersion === sinceVersion) {
        const curTypingAt = state.typingPreview?.updatedAt ?? 0;
        if (curTypingAt <= typingAt) {
          res.json({ unchanged: true, serverTime: Date.now() });
          return;
        }
      }
      res.json({ state });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/game', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const body = (req.body ?? {}) as Record<string, unknown>;
      const type = String(body.type || '');
      const playerToken = String(body.playerToken || '').trim();

      const limitCfg = gamePostLimits[type];
      if (limitCfg) {
        const ip = getClientIp(req);
        if (!checkRateLimit(`game:${type}:${ip}`, limitCfg.max, limitCfg.windowMs)) {
          res.status(429).json({ error: RATE_LIMIT_ERROR_MESSAGE });
          return;
        }
      }

      const authToken = getSessionToken(req) ?? (typeof body.authToken === 'string' ? body.authToken : undefined);

      if (type === 'create_room') {
        const state = await roomManager.createRoomHttp(
          String(body.playerName || 'Spieler 1'),
          playerToken,
          body.settings as Partial<RoomSettings> | undefined,
          { color: body.color, avatar: body.avatar, authToken }
        );
        res.json({ state });
        return;
      }

      if (type === 'join_room') {
        const result = await roomManager.joinRoomHttp(
          String(body.roomCode || ''),
          String(body.playerName || 'Spieler'),
          playerToken,
          { color: body.color, avatar: body.avatar, authToken }
        );
        if (result.error || !result.state) {
          res.status(404).json({ error: result.error || 'Raum nicht gefunden.' });
          return;
        }
        res.json({ state: result.state });
        return;
      }

      const roomCode = String(body.roomCode || '').trim().toUpperCase();
      const outcome = await roomManager.handleActionHttp({
        roomCode,
        playerToken,
        action: authToken ? { ...body, authToken } : body,
      });
      if (outcome.left) {
        res.json({ left: true });
        return;
      }
      if (outcome.expired) {
        res.status(404).json({ expired: true, error: outcome.error || 'Raum existiert nicht mehr.' });
        return;
      }
      if (outcome.kicked) {
        res.json({ kicked: true, reason: outcome.error || 'Du bist nicht mehr im Raum.' });
        return;
      }
      if (outcome.error && !outcome.state) {
        res.status(400).json({ error: outcome.error });
        return;
      }
      res.json({
        state: outcome.state,
        wordFeedback: outcome.wordFeedback,
        error: outcome.error,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    let viteMiddleware: express.RequestHandler | null = null;
    const viteReady = (async () => {
      const { createServer: createViteServer } = await import('vite');
      const enableHmr = process.env.ENABLE_HMR === 'true';
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          ws: { server },
          hmr: enableHmr,
        },
        appType: 'spa',
      });
      viteMiddleware = vite.middlewares;
      return vite;
    })();

    app.use(async (req, res, next) => {
      if (viteMiddleware) {
        viteMiddleware(req, res, next);
        return;
      }
      try {
        const vite = await viteReady;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build nicht gefunden.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`KrillTiefe Server läuft auf http://0.0.0.0:${port}`);
    setTimeout(() => {
      try {
        warmupPromptVocabulary();
        germanDict.warmup();
      } catch {}
      void roomManager.warmupFromStorage();
    }, 50);
  });
}

bootstrap().catch((err) => {
  console.error('Fehler beim Starten des Servers:', err);
  process.exit(1);
});
