'use strict';
// Minimal static server for the Mutant site. No dependencies.
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = +process.env.PORT || 3000, ROOT = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.ico': 'image/x-icon' };
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' };
const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, HEAD); return res.end('Method not allowed'); }
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400, HEAD); return res.end('Bad request'); }
  if (p === '/api/health') { res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, HEAD)); return res.end('{"ok":true}'); }
  const file = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!file.startsWith(ROOT + path.sep) || !TYPES[path.extname(file)]) { res.writeHead(404, HEAD); return res.end('Not found'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, HEAD); return res.end('Not found'); }
    res.writeHead(200, Object.assign({ 'Content-Type': TYPES[path.extname(file)], 'Cache-Control': 'no-cache' }, HEAD));
    res.end(req.method === 'HEAD' ? undefined : data);
  });
});
if (require.main === module) server.listen(PORT, '0.0.0.0', () => console.log('Mutant on ' + PORT));
module.exports = server;
