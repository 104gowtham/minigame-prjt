import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const port = Number(process.env.PORT || 5173);
const host = process.env.HOST || '0.0.0.0';

const clients = new Set();

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
};

function sendReload() {
  for (const res of clients) {
    res.write('data: reload\n\n');
  }
}

function safePath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const rel = decoded === '/' ? '/index.html' : decoded;
  const full = path.normalize(path.join(root, rel));
  if (!full.startsWith(root)) return null;
  return full;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/__livereload') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    res.write('retry: 1000\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }

  if (url.pathname === '/__health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, root, port }));
    return;
  }

  const filePath = safePath(url.pathname);
  if (!filePath) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    let target = filePath;
    if (!err && stat.isDirectory()) target = path.join(filePath, 'index.html');
    fs.readFile(target, (readErr, data) => {
      if (readErr) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      const ext = path.extname(target).toLowerCase();
      res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
      res.end(data);
    });
  });
});

// Watch for changes (recursive where supported)
const watchTargets = [root];
const ignore = (p) => /(^|[\\/])(\.git|node_modules|\.DS_Store)([\\/]|$)/.test(p);
let timer = null;
function scheduleReload(filename) {
  if (!filename) return;
  const s = String(filename);
  if (ignore(s)) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    console.log(`[reload] ${s}`);
    sendReload();
  }, 120);
}

try {
  fs.watch(root, { recursive: true }, (_event, filename) => scheduleReload(filename));
  console.log('[watch] recursive fs.watch enabled');
} catch (e) {
  // Fallback: watch top-level files/dirs non-recursively
  console.log('[watch] recursive watch unavailable, using shallow watchers');
  const watchDir = (dir) => {
    try {
      fs.watch(dir, (_event, filename) => scheduleReload(path.join(dir, filename || '')));
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory() && !ignore(entry.name)) watchDir(path.join(dir, entry.name));
      }
    } catch {}
  };
  watchDir(root);
}

server.listen(port, host, () => {
  console.log(`Live test site running at http://localhost:${port}`);
  console.log(`Serving: ${root}`);
});
