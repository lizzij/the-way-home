/**
 * Unified static + WebSocket multiplayer server for The Way Home / 回家的路.
 * Serves `dist/` plus `/ws` (real-time rooms) and `/api/ledger` (community walkers).
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachWebSocketServer } from './wsServer.mjs';
import { LedgerStore } from './ledgerStore.mjs';
import { RoomManager } from './roomManager.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');

const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const PORT = Number.parseInt(process.env.PORT || '4173', 10);
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.mp4': 'video/mp4',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg; codecs=opus',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'SAMEORIGIN',
};

const ledger = new LedgerStore();
const rooms = new RoomManager(ledger);

const server = http.createServer((req, res) => {
  if (!req.url || req.url.length > 2048) {
    res.writeHead(414, SECURITY_HEADERS);
    res.end('URI Too Long');
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { ...SECURITY_HEADERS, Allow: 'GET, HEAD' });
    res.end('Method Not Allowed');
    return;
  }

  let pathname;
  try {
    const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400, SECURITY_HEADERS);
    res.end('Bad Request');
    return;
  }

  if (pathname === '/api/health') {
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': CORS_ORIGIN,
    });
    res.end(JSON.stringify({ ok: true, rooms: rooms.listRooms().length, totalWalks: ledger.totalWalks }));
    return;
  }

  if (pathname === '/api/ledger') {
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': CORS_ORIGIN,
    });
    // Never expose live room codes publicly so private invite rooms stay private.
    res.end(JSON.stringify(ledger.getSummary(24)));
    return;
  }

  // Serve built static assets from dist/
  let relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  let filePath = path.resolve(DIST_DIR, relPath);
  if (filePath !== DIST_DIR && !filePath.startsWith(DIST_DIR + path.sep)) {
    res.writeHead(403, SECURITY_HEADERS);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // Fallback to index.html for SPA/query links
    if (!path.extname(relPath)) {
      filePath = path.join(DIST_DIR, 'index.html');
    } else {
      res.writeHead(404, SECURITY_HEADERS);
      res.end('Not Found');
      return;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] || 'application/octet-stream';
  const cacheControl = ext === '.html' ? 'no-cache' : 'public, max-age=300';

  res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': contentType, 'Cache-Control': cacheControl });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
});

const wss = attachWebSocketServer(server, '/ws', { allowedOrigin: CORS_ORIGIN });
wss.on('connection', (client) => {
  rooms.handleConnection(client);
});

server.listen(PORT, HOST, () => {
  console.log(`[the-way-home] multiplayer server listening on http://${HOST}:${PORT}/ (WS: /ws, API: /api/ledger)`);
});

process.on('SIGINT', () => {
  rooms.stop();
  wss.closeAll();
  server.close(() => process.exit(0));
});
process.on('SIGTERM', () => {
  rooms.stop();
  wss.closeAll();
  server.close(() => process.exit(0));
});
