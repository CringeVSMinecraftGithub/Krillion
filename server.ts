import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocketServer } from 'ws';
import {
  deletePreset,
  getLeaderboard,
  getPlayerStats,
  getRecentMatches,
  listSavedPresets,
  savePreset,
} from './server/database.ts';
import { germanDict } from './server/germanDictionary.ts';
import { ALL_PROMPTS_COUNT } from './server/promptBank.ts';
import { RoomManager } from './server/roomManager.ts';

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const roomManager = new RoomManager();

  wss.on('connection', (ws) => {
    roomManager.handleConnection(ws);
  });

  // REST API Routes
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      promptsCount: ALL_PROMPTS_COUNT,
      aiSemanticEnabled: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
    });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: roomManager.getPublicRooms() });
  });

  app.get('/api/leaderboard', (_req, res) => {
    res.json({
      players: getLeaderboard(25),
      recentMatches: getRecentMatches(15),
    });
  });

  app.get('/api/stats/:playerKey', (req, res) => {
    const key = String(req.params.playerKey || '').trim();
    if (!key) {
      res.status(400).json({ error: 'Ungültiger Spieler-Schlüssel.' });
      return;
    }
    res.json({ stats: getPlayerStats(key) });
  });

  app.get('/api/presets', (_req, res) => {
    res.json({ presets: listSavedPresets() });
  });

  app.post('/api/presets', (req, res) => {
    const { name, settings } = req.body ?? {};
    if (!name || typeof name !== 'string' || !settings || typeof settings !== 'object') {
      res.status(400).json({ error: 'Name und Einstellungen sind erforderlich.' });
      return;
    }
    const created = savePreset(name, settings);
    res.json({ preset: created });
  });

  app.delete('/api/presets/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Ungültige Preset-ID.' });
      return;
    }
    deletePreset(id);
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
