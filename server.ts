import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocketServer } from 'ws';
import {
  advanceTimersInRoom,
  buildClientRoomState,
  createStoredRoom,
  handleStoredRoomAction,
  joinStoredRoom,
  listPublicStoredRooms,
  type SerializableRoom,
} from './server/gameCore.ts';
import { germanDict } from './server/germanDictionary.ts';
import { ALL_PROMPTS_COUNT } from './server/promptBank.ts';
import { RoomManager } from './server/roomManager.ts';
import {
  deletePresetAsync,
  getLeaderboardAsync,
  getPlayerStatsAsync,
  getRecentMatchesAsync,
  getStorageModeLabel,
  listSavedPresetsAsync,
  loadRoomStateJson,
  savePresetAsync,
  saveRoomStateJson,
} from './server/storage.ts';

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const roomManager = new RoomManager();

  const aliveSockets = new WeakMap<object, boolean>();

  wss.on('connection', (ws) => {
    aliveSockets.set(ws, true);
    ws.on('pong', () => {
      aliveSockets.set(ws, true);
    });
    roomManager.handleConnection(ws);
  });

  const heartbeatInterval = setInterval(() => {
    for (const client of wss.clients) {
      if (aliveSockets.get(client) === false) {
        client.terminate();
        continue;
      }
      aliveSockets.set(client, false);
      try {
        client.ping();
      } catch {}
    }
  }, 10_000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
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

  app.get('/api/rooms', async (_req, res) => {
    const wsRooms = roomManager.getPublicRooms();
    const httpRooms = await listPublicStoredRooms();
    const merged = new Map(httpRooms.map((r) => [r.code, r]));
    for (const r of wsRooms) merged.set(r.code, r);
    res.json({ rooms: Array.from(merged.values()) });
  });

  app.get('/api/leaderboard', async (_req, res) => {
    const [players, recentMatches] = await Promise.all([
      getLeaderboardAsync(25),
      getRecentMatchesAsync(15),
    ]);
    res.json({ players, recentMatches });
  });

  app.get('/api/stats/:playerKey', async (req, res) => {
    const key = String(req.params.playerKey || '').trim();
    if (!key) {
      res.status(400).json({ error: 'Ungültiger Spieler-Schlüssel.' });
      return;
    }
    res.json({ stats: await getPlayerStatsAsync(key) });
  });

  app.get('/api/presets', async (_req, res) => {
    res.json({ presets: await listSavedPresetsAsync() });
  });

  app.post('/api/presets', async (req, res) => {
    const { name, settings } = req.body ?? {};
    if (!name || typeof name !== 'string' || !settings || typeof settings !== 'object') {
      res.status(400).json({ error: 'Name und Einstellungen sind erforderlich.' });
      return;
    }
    const created = await savePresetAsync(name, settings);
    res.json({ preset: created });
  });

  app.delete('/api/presets/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Ungültige Preset-ID.' });
      return;
    }
    await deletePresetAsync(id);
    res.json({ ok: true });
  });

  app.post('/api/spellcheck-preview', (req, res) => {
    const word = String(req.body?.word ?? '').trim();
    const customWords = Array.isArray(req.body?.customWords)
      ? req.body.customWords.map((w: unknown) => String(w))
      : [];
    const analysis = germanDict.analyzeWord(word, customWords);
    res.json({ analysis });
  });

  // HTTP Serverless Sync fallback endpoints (for testing/compatibility)
  app.get('/api/game', async (req, res) => {
    const code = String(req.query.code || '').trim().toUpperCase();
    const playerId = String(req.query.playerId || '').trim();
    if (!code || !playerId) {
      res.status(400).json({ error: 'code und playerId erforderlich.' });
      return;
    }
    const raw = await loadRoomStateJson(code);
    if (!raw) {
      res.status(404).json({ error: 'Raum existiert nicht mehr.' });
      return;
    }
    const room = JSON.parse(raw) as SerializableRoom;
    const changed = await advanceTimersInRoom(room);
    if (!room.players[playerId]) {
      res.json({ kicked: true, reason: 'Du bist nicht mehr im Raum.' });
      return;
    }
    if (changed) {
      await saveRoomStateJson(code, JSON.stringify(room));
    }
    res.json({ state: buildClientRoomState(room, playerId) });
  });

  app.post('/api/game', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const type = String(body.type || '');
    const playerToken = String(body.playerToken || '').trim();

    if (type === 'create_room') {
      const { room, playerId } = await createStoredRoom(
        String(body.playerName || 'Spieler 1'),
        playerToken,
        body.settings as Record<string, unknown> | undefined
      );
      res.json({ state: buildClientRoomState(room, playerId) });
      return;
    }

    if (type === 'join_room') {
      const result = await joinStoredRoom(
        String(body.roomCode || ''),
        String(body.playerName || 'Spieler'),
        playerToken
      );
      if (result.error || !result.room) {
        res.status(404).json({ error: result.error || 'Raum nicht gefunden.' });
        return;
      }
      res.json({ state: buildClientRoomState(result.room, playerToken) });
      return;
    }

    const roomCode = String(body.roomCode || '').trim().toUpperCase();
    const outcome = await handleStoredRoomAction({
      roomCode,
      playerId: playerToken,
      action: body,
    });
    if (outcome.left) {
      res.json({ left: true });
      return;
    }
    if (outcome.error && !outcome.room) {
      res.status(400).json({ error: outcome.error });
      return;
    }
    res.json({
      state: outcome.room ? buildClientRoomState(outcome.room, playerToken) : undefined,
      wordFeedback: outcome.wordFeedback,
      error: outcome.error,
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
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
  });
}

bootstrap().catch((err) => {
  console.error('Fehler beim Starten des Servers:', err);
  process.exit(1);
});
