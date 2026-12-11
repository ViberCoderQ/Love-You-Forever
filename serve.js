// Minimal static file server for running this app locally (same reasoning as kid-zone-app:
// opening index.html via file:// blocks things browsers restrict to http(s), like camera/file
// uploads behaving consistently and service workers later on).
const http = require('http');
const fs = require('fs');
const path = require('path');

// 8791/8792 are used by the coloring-app's live server + test suite, 8793 by Kid Zone. This one
// is just for local use of this app, so it can run alongside both without colliding.
const PORT = 8794;
const ROOT = __dirname;
const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webmanifest': 'application/manifest+json',
};

http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  const filePath = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);
  if (!filePath.startsWith(ROOT)) { res.writeHead(403); res.end('forbidden'); return; }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}).listen(PORT, () => console.log(`Love You Foreverr server running at http://localhost:${PORT}`));
