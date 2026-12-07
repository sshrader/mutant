'use strict';
// Minimal static server for the Mutant site. No dependencies.
const crypto = require('crypto'), http = require('http'), fs = require('fs'), path = require('path');
const PORT = +process.env.PORT || 3000, ROOT = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.ico': 'image/x-icon' };
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' };
const json = (res, code, obj) => { res.writeHead(code, Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, HEAD)); res.end(JSON.stringify(obj)); };
// ---- coin metadata: the launch needs a URI to a small JSON file (and an image). Images are checked by magic bytes, not by what the browser says. ----
const META = () => path.join(process.env.DATA_DIR || path.join(__dirname, 'data'), 'meta');
const MAX_IMG = 3 * 1024 * 1024, IMG_MIME = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const sniff = (b) => (b.length > 12 && b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG' ? 'png' : b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : b.toString('latin1', 0, 3) === 'GIF' ? 'gif' : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : '');
const originOf = (req) => (process.env.PUBLIC_URL || ((req.headers['x-forwarded-proto'] || 'http').split(',')[0] + '://' + req.headers.host)).replace(/\/$/, '');
function createMetadata(req, res) {
  let body = '', over = false; req.on('data', (d) => { body += d; if (body.length > MAX_IMG * 1.4 + 5000) { over = true; req.destroy(); } });
  req.on('end', () => {
    if (over) return json(res, 413, { error: 'Image too large (3 MB max).' });
    let a; try { a = JSON.parse(body); } catch (e) { return json(res, 400, { error: 'bad json' }); }
    const name = String(a.name || '').trim().slice(0, 32), symbol = String(a.symbol || '').trim().slice(0, 10), description = String(a.description || '').trim().slice(0, 500);
    if (!name || !symbol) return json(res, 400, { error: 'Name and symbol are required.' });
    const base = originOf(req), id = crypto.randomBytes(8).toString('hex'); let image = base + '/favicon.svg';
    fs.mkdirSync(META(), { recursive: true });
    const m = /^data:image\/(?:png|jpe?g|gif|webp);base64,([A-Za-z0-9+\/=]+)$/.exec(String(a.image || ''));
    if (a.image) {
      const buf = m ? Buffer.from(m[1], 'base64') : null, ext = buf && sniff(buf);
      if (!ext || buf.length > MAX_IMG) return json(res, 400, { error: 'Add a PNG, JPG, GIF or WEBP image under 3 MB.' });
      fs.writeFileSync(path.join(META(), id + '.' + ext), buf); image = base + '/images/' + id + '.' + ext;
    }
    fs.writeFileSync(path.join(META(), id + '.json'), JSON.stringify({ name, symbol, description, image, external_url: base, createdOn: base }));
    json(res, 201, { id, uri: base + '/metadata/' + id + '.json', image });
  });
}
function serveMeta(p, res) {
  const m = /^\/(metadata|images)\/([a-f0-9]{16})\.(json|png|jpg|gif|webp)$/.exec(p); if (!m) return false;
  if ((m[1] === 'metadata') !== (m[3] === 'json')) return false;
  fs.readFile(path.join(META(), m[2] + '.' + m[3]), (err, data) => {
    if (err) { res.writeHead(404, HEAD); return res.end('Not found'); }
    res.writeHead(200, Object.assign({ 'Content-Type': m[3] === 'json' ? 'application/json' : IMG_MIME[m[3]], 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*' }, HEAD)); res.end(data);
  });
  return true;
}
let lib; const chain = () => (lib = lib || import('./lib/chain.mjs'));
const server = http.createServer((req, res) => {
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400, HEAD); return res.end('Bad request'); }
  if (p === '/api/coins' && req.method === 'GET') {
    const dir = process.env.DATA_DIR || path.join(__dirname, 'data'); let jobs = {};
    try { jobs = JSON.parse(fs.readFileSync(path.join(dir, 'jobs.json'), 'utf8')); } catch (e) {}
    const coins = Object.values(jobs).sort((a, b) => b.createdAt - a.createdAt).slice(0, 60).map((j) => {
      let pr = null; try { pr = JSON.parse(fs.readFileSync(path.join(dir, 'progress', j.id + '.json'), 'utf8')); } catch (e) {}
      const last = pr && pr.samples && pr.samples[pr.samples.length - 1];
      return { id: j.id, mint: j.mint, name: j.name, symbol: j.symbol, stage: pr && pr.state ? pr.state.stage : 0, cap: last ? last.cap : null, error: pr ? pr.lastError || null : 'tracker has not started', note: pr ? pr.lastReason : null };
    });
    return json(res, 200, { coins });
  }
  if (p === '/api/config' && req.method === 'GET') {
    // The browser needs the platform account (PLATFORM_ID) and, optionally, a private devnet RPC. No platform yet means the owner can create one from the page.
    return json(res, 200, { platform: process.env.PLATFORM_ID || null, rpc: process.env.DEVNET_RPC_PUBLIC || null, publicUrl: process.env.PUBLIC_URL || null });
  }
  if (p === '/api/metadata' && req.method === 'POST') return createMetadata(req, res);
  if (req.method === 'GET' && serveMeta(p, res)) return;
  if (p === '/api/register' && req.method === 'POST') {
    let body = ''; req.on('data', (d) => { body += d; if (body.length > 2000) req.destroy(); });
    return req.on('end', () => { let a; try { a = JSON.parse(body); } catch (e) { return json(res, 400, { error: 'bad json' }); }
      chain().then((d) => d.register(a)).then((r) => json(res, 200, { ok: true, id: r.job.id })).catch((e) => json(res, 400, { error: String(e.message || e) })); });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, HEAD); return res.end('Method not allowed'); }
  if (p === '/api/health') { res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, HEAD)); return res.end('{"ok":true}'); }
  const m = p.match(/^\/api\/progress\/([A-Za-z0-9_-]{1,64})$/);
  if (m) {
    return fs.readFile(path.join(process.env.DATA_DIR || path.join(__dirname, 'data'), 'progress', m[1].slice(0, 12) + '.json'), 'utf8', (err, txt) => {
      if (err) { res.writeHead(404, HEAD); return res.end('Not found'); }
      let d; try { d = JSON.parse(txt); } catch (e) { res.writeHead(500, HEAD); return res.end('Bad progress file'); }
      const out = { id: d.id, pathId: d.pathId, state: d.state, events: d.events, lastReason: d.lastReason, lastError: d.lastError || null, samples: d.samples.slice(-60) };
      res.writeHead(200, Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }, HEAD)); res.end(JSON.stringify(out));
    });
  }
  const file = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!file.startsWith(ROOT + path.sep) || !TYPES[path.extname(file)]) { res.writeHead(404, HEAD); return res.end('Not found'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, HEAD); return res.end('Not found'); }
    res.writeHead(200, Object.assign({ 'Content-Type': TYPES[path.extname(file)], 'Cache-Control': 'no-cache' }, HEAD));
    res.end(req.method === 'HEAD' ? undefined : data);
  });
});
if (require.main === module) server.listen(PORT, '0.0.0.0', () => { console.log('Mutant on ' + PORT); chain().then((d) => d.resume()).catch((e) => console.error('resume failed:', e.message)); });
module.exports = server;
