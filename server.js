'use strict';
// Minimal static server for the Mutant site. No dependencies.
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = +process.env.PORT || 3000, ROOT = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.ico': 'image/x-icon' };
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' };
const crypto = require('crypto');
// Devnet test API (lib/devnet.mjs). Off unless TEST_TOKEN is set. It spends a throwaway DEVNET wallet only.
const json = (res, code, obj) => { res.writeHead(code, Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, HEAD)); res.end(JSON.stringify(obj)); };
const authOk = (req) => { const want = Buffer.from(process.env.TEST_TOKEN || ''), got = Buffer.from(String(req.headers['x-test-token'] || '')); return want.length > 0 && want.length === got.length && crypto.timingSafeEqual(want, got); };
let lib; const devnet = () => (lib = lib || import('./lib/devnet.mjs'));
function testApi(req, res, p) {
  if (!process.env.TEST_TOKEN) return json(res, 404, { error: 'Test API is off. Set TEST_TOKEN to turn it on.' });
  if (!authOk(req)) return json(res, 401, { error: 'Wrong token.' });
  const act = p.slice('/api/test/'.length), logs = [];
  let body = ''; req.on('data', (d) => { body += d; if (body.length > 10000) req.destroy(); });
  req.on('end', async () => {
    try {
      const a = body ? JSON.parse(body) : {}, d = await devnet(), log = (m) => logs.push(m);
      const run = { status: () => d.status(), airdrop: () => d.airdrop(+a.sol || 1), platform: () => d.createPlatform(), launch: () => d.launch({ name: String(a.name || '').slice(0, 32), symbol: String(a.symbol || '').slice(0, 10), raise: +a.raise || 3, buy: +a.buy || 0 }, log), buy: () => d.buy({ id: String(a.id || ''), sol: +a.sol }, log) }[act];
      if (!run || (act !== 'status' && req.method !== 'POST')) return json(res, 404, { error: 'No such action.' });
      json(res, 200, Object.assign({ ok: true, logs }, await run()));
    } catch (e) { json(res, 500, { ok: false, error: String(e.message || e), logs }); }
  });
}
const server = http.createServer((req, res) => {
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400, HEAD); return res.end('Bad request'); }
  if (p.startsWith('/api/test/')) return testApi(req, res, p);
  if (p === '/api/coins' && req.method === 'GET') {
    const dir = process.env.DATA_DIR || path.join(__dirname, 'data'); let jobs = {};
    try { jobs = JSON.parse(fs.readFileSync(path.join(dir, 'jobs.json'), 'utf8')); } catch (e) {}
    const coins = Object.values(jobs).sort((a, b) => b.createdAt - a.createdAt).slice(0, 60).map((j) => {
      let pr = null; try { pr = JSON.parse(fs.readFileSync(path.join(dir, 'progress', j.id + '.json'), 'utf8')); } catch (e) {}
      const last = pr && pr.samples && pr.samples[pr.samples.length - 1];
      return { id: j.id, mint: j.mint, name: j.name, symbol: j.symbol, stage: pr && pr.state ? pr.state.stage : 0, cap: last ? last.cap : null };
    });
    return json(res, 200, { coins });
  }
  if (p === '/api/config' && req.method === 'GET') {
    return devnet().then((d) => d.platformAddress()).then((platform) => json(res, 200, { platform, rpc: process.env.PUBLIC_SOLANA_RPC_URL || 'https://api.devnet.solana.com' })).catch((e) => json(res, 503, { error: String(e.message || e) }));
  }
  if (p === '/api/register' && req.method === 'POST') {
    let body = ''; req.on('data', (d) => { body += d; if (body.length > 2000) req.destroy(); });
    return req.on('end', () => { let a; try { a = JSON.parse(body); } catch (e) { return json(res, 400, { error: 'bad json' }); }
      devnet().then((d) => d.register(a)).then((r) => json(res, 200, { ok: true, id: r.job.id })).catch((e) => json(res, 400, { error: String(e.message || e) })); });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, HEAD); return res.end('Method not allowed'); }
  if (p === '/api/health') { res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, HEAD)); return res.end('{"ok":true}'); }
  const m = p.match(/^\/api\/progress\/([A-Za-z0-9_-]{1,64})$/);
  if (m) {
    return fs.readFile(path.join(process.env.DATA_DIR || path.join(__dirname, 'data'), 'progress', m[1] + '.json'), 'utf8', (err, txt) => {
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
if (require.main === module) server.listen(PORT, '0.0.0.0', () => { console.log('Mutant on ' + PORT); devnet().then((d) => d.resume()).catch((e) => console.error('resume failed:', e.message)); });
module.exports = server;
