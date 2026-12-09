'use strict';
// Minimal static server for the Mutant site. No dependencies.
const crypto = require('crypto'), http = require('http'), fs = require('fs'), path = require('path');
const G = require('./public/genome.js'), E = require('./sim/evolution.js');
const PORT = +process.env.PORT || 3000, ROOT = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.webm': 'video/webm' };
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' };
const json = (res, code, obj) => { res.writeHead(code, Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, HEAD)); res.end(JSON.stringify(obj)); };
// ---- coins the server watches (written by lib/chain.mjs) ----
const DATA = () => process.env.DATA_DIR || path.join(__dirname, 'data');
const readJobs = () => { try { return JSON.parse(fs.readFileSync(path.join(DATA(), 'jobs.json'), 'utf8')); } catch (e) { return {}; } };
const readProgress = (id) => { try { return JSON.parse(fs.readFileSync(path.join(DATA(), 'progress', id + '.json'), 'utf8')); } catch (e) { return null; } };
const readWitness = (id) => { try { return JSON.parse(fs.readFileSync(path.join(DATA(), 'witness', id + '.json'), 'utf8')); } catch (e) { return {}; } };
const escx = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const jobByMint = (mint) => Object.values(readJobs()).find((j) => j.mint === mint) || null;
const pathOf = (job) => { try { const all = E.loadPaths(); return all.find((p) => p.id === (job && job.pathId)) || all.find((p) => p.id === NW.defaultPath()); } catch (e) { return null; } };
const stageOf = (job) => { const pr = job && readProgress(job.id); return pr && pr.state ? pr.state.stage : 0; };
const formOf = (job) => { const pd = pathOf(job); return G.formFor(stageOf(job), pd ? pd.stages.length : 4); };

// ---- coin metadata: the launch needs a URI to a small JSON file (and an image). Images are checked by magic bytes, not by what the browser says. ----
const META = () => path.join(process.env.DATA_DIR || path.join(__dirname, 'data'), 'meta');
const MAX_IMG = 3 * 1024 * 1024, IMG_MIME = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const sniff = (b) => (b.length > 12 && b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG' ? 'png' : b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : b.toString('latin1', 0, 3) === 'GIF' ? 'gif' : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : '');
const originOf = (req) => (process.env.PUBLIC_URL || ((req.headers['x-forwarded-proto'] || 'http').split(',')[0] + '://' + req.headers.host)).replace(/\/$/, '');
// Social links on a coin. Only https links are kept, an X or Telegram link must be on that site, and a bare handle becomes a profile link.
function cleanLink(kind, raw) {
  let v = String(raw || '').trim(); if (!v) return '';
  const label = { website: 'The website', twitter: 'The X link', telegram: 'The Telegram link' }[kind];
  if (v.length > 200) throw new Error(label + ' is too long.');
  if (kind !== 'website' && /^@?[A-Za-z0-9_]{1,32}$/.test(v)) return (kind === 'twitter' ? 'https://x.com/' : 'https://t.me/') + v.replace(/^@/, '');
  if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
  let u; try { u = new URL(v); } catch (e) { throw new Error(label + ' is not a valid link.'); }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (u.username || u.password || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) throw new Error(label + ' is not a valid link.');
  if (kind === 'twitter' && !['x.com', 'twitter.com', 'mobile.twitter.com'].includes(host)) throw new Error('The X link must be on x.com or twitter.com.');
  if (kind === 'telegram' && !['t.me', 'telegram.me'].includes(host)) throw new Error('The Telegram link must be on t.me.');
  u.protocol = 'https:'; u.hash = ''; return u.href;
}
class ApiErr extends Error { constructor(code, msg) { super(msg); this.code = code; } }
// Writes a coin's metadata file (and image) and returns where it lives. Shared by the launch page and the launch API.
function makeMeta(a, base) {
  const name = String(a.name || '').trim().slice(0, 32), symbol = String(a.symbol || '').trim().slice(0, 10), description = String(a.description || '').trim().slice(0, 500);
  if (!name || !symbol) throw new ApiErr(400, 'Name and symbol are required.');
  let links; try { links = { website: cleanLink('website', a.website), twitter: cleanLink('twitter', a.twitter), telegram: cleanLink('telegram', a.telegram) }; } catch (e) { throw new ApiErr(400, e.message); }
  const id = crypto.randomBytes(8).toString('hex'); let image = base + '/favicon.svg';
  const m = /^data:image\/(?:png|jpe?g|gif|webp);base64,([A-Za-z0-9+\/=]+)$/.exec(String(a.image || ''));
  let buf = null, ext = null;
  if (a.image) {
    buf = m ? Buffer.from(m[1], 'base64') : null; ext = buf && sniff(buf);
    if (!ext || buf.length > MAX_IMG) throw new ApiErr(400, 'Add a PNG, JPG, GIF or WEBP image under 3 MB.');
  }
  fs.mkdirSync(META(), { recursive: true });
  if (buf) { fs.writeFileSync(path.join(META(), id + '.' + ext), buf); image = base + '/images/' + id + '.' + ext; }
    fs.writeFileSync(path.join(META(), id + '.json'), JSON.stringify(Object.assign({ name, symbol, description, image, external_url: base, createdOn: base, evolving: !a.image }, links.website ? { website: links.website } : {}, links.twitter ? { twitter: links.twitter } : {}, links.telegram ? { telegram: links.telegram } : {}, { extensions: Object.fromEntries(Object.entries(links).filter((x) => x[1])) })));
  return { id, uri: base + '/metadata/' + id + '.json', image };
}
function createMetadata(req, res) {
  let body = '', over = false; req.on('data', (d) => { body += d; if (body.length > MAX_IMG * 1.4 + 5000) { over = true; req.destroy(); } });
  req.on('end', () => {
    if (over) return json(res, 413, { error: 'Image too large (3 MB max).' });
    let a; try { a = JSON.parse(body); } catch (e) { return json(res, 400, { error: 'bad json' }); }
    try { json(res, 201, makeMeta(a, originOf(req))); } catch (e) { json(res, e.code || 400, { error: e.message }); }
  });
}
// ---- the launch API: POST /api/launch with an API key. Off unless LAUNCH_API_KEY is set on the server. ----
const launchDay = () => path.join(DATA(), 'launch-count.json');
function launchApi(req, res) {
  const key = process.env.LAUNCH_API_KEY;
  if (!key) return json(res, 503, { error: 'The launch API is switched off. Set LAUNCH_API_KEY on the server to turn it on.' });
  const given = String(req.headers['x-api-key'] || (/^Bearer (.+)$/.exec(req.headers.authorization || '') || [])[1] || '');
  const ha = crypto.createHash('sha256').update(given).digest(), hb = crypto.createHash('sha256').update(key).digest();
  if (!crypto.timingSafeEqual(ha, hb)) return json(res, 401, { error: 'Missing or wrong API key. Send it as the x-api-key header.' });
  let body = '', over = false; req.on('data', (d) => { body += d; if (body.length > MAX_IMG * 1.4 + 8000) { over = true; req.destroy(); } });
  req.on('end', async () => {
    if (over) return json(res, 413, { error: 'Image too large (3 MB max).' });
    let a; try { a = JSON.parse(body); } catch (e) { return json(res, 400, { error: 'bad json' }); }
    try {
      const lim = { maxBuySol: +process.env.LAUNCH_MAX_BUY_SOL || 0.5, maxPerDay: +process.env.LAUNCH_MAX_PER_DAY || 20, minRaise: 1, maxRaise: 10 };
      const fixed = NW.network() === 'mainnet' ? NW.MAINNET_RAISE() : null, raiseSol = a.raiseSol === undefined ? (fixed || 3) : +a.raiseSol, buySol = a.buySol === undefined ? 0 : +a.buySol;
      if (fixed ? raiseSol !== fixed : !(raiseSol >= lim.minRaise && raiseSol <= lim.maxRaise)) throw new ApiErr(400, fixed ? 'raiseSol is fixed at ' + fixed + ' on mainnet.' : 'raiseSol must be between ' + lim.minRaise + ' and ' + lim.maxRaise + '.');
      if (!(buySol >= 0 && buySol <= lim.maxBuySol)) throw new ApiErr(400, 'buySol must be between 0 and ' + lim.maxBuySol + ' (LAUNCH_MAX_BUY_SOL).');
      if (a.creator !== undefined && !MINT_RE.test(String(a.creator))) throw new ApiErr(400, 'creator is not a wallet address.');
      const pathId = String(a.pathId || NW.defaultPath()); if (!NW.livePaths().some((x) => x.id === pathId)) throw new ApiErr(400, 'Unknown ' + NW.network() + ' evolution path.');
      const today = new Date().toISOString().slice(0, 10); let c = { day: today, n: 0 }; try { c = JSON.parse(fs.readFileSync(launchDay(), 'utf8')); } catch (e) {}
      if (c.day !== today) c = { day: today, n: 0 };
      if (c.n >= lim.maxPerDay) throw new ApiErr(429, 'Daily launch limit reached (' + lim.maxPerDay + '). Raise LAUNCH_MAX_PER_DAY to allow more.');
      const meta = makeMeta(a, originOf(req)); // validates the name, symbol, links and image before anything touches the chain
      const out = await (module.exports.launchFn || ((o) => import('./lib/launcher.mjs').then((L) => L.run(o))))({ creator: a.creator, name: String(a.name).trim().slice(0, 32), symbol: String(a.symbol).trim().slice(0, 10), uri: meta.uri, raiseSol, buySol, pathId, metaId: meta.id });
      c.n++; fs.mkdirSync(DATA(), { recursive: true }); fs.writeFileSync(launchDay(), JSON.stringify(c));
      json(res, 201, Object.assign({ metaId: meta.id, uri: meta.uri, image: meta.image, name: String(a.name).trim().slice(0, 32), symbol: String(a.symbol).trim().slice(0, 10), pathId, coinPage: out.mint ? originOf(req) + '/coin/' + out.mint : null }, out));
    } catch (e) { json(res, e.code || 400, { error: String(e.message || e) }); }
  });
}
function serveMeta(p, req, res) {
  const m = /^\/(metadata|images)\/([a-f0-9]{16})\.(json|png|jpg|gif|webp)$/.exec(p); if (!m) return false;
  if ((m[1] === 'metadata') !== (m[3] === 'json')) return false;
  fs.readFile(path.join(META(), m[2] + '.' + m[3]), (err, data) => {
    if (err) { res.writeHead(404, HEAD); return res.end('Not found'); }
    let body = data, cache = 'public, max-age=3600';
    if (m[3] === 'json') {
      // A coin made without its own image shows its creature, which changes form as the coin mutates. This file is hosted by us, so what it says is our word, not the chain's.
      try {
        const doc = JSON.parse(data), job = Object.values(readJobs()).find((j) => j.metaId === m[2]);
        if (doc.evolving && job) {
          const base = originOf(req), pd = pathOf(job), st = stageOf(job), gn = gnOf(job.mint);
          doc.image = base + '/creature/' + job.mint + '.svg?s=' + st; doc.external_url = base + '/coin/' + job.mint;
          doc.attributes = [{ trait_type: 'Stage', value: pd ? pd.stages[Math.min(st, pd.stages.length - 1)].name : String(st) }].concat(gn.traits.map((t) => ({ trait_type: t[0], value: t[1] })));
          doc.properties = { files: [{ uri: doc.image, type: 'image/svg+xml' }], category: 'image' }; cache = 'public, max-age=30';
        }
        delete doc.evolving; body = JSON.stringify(doc);
      } catch (e) { /* serve the file as it is */ }
    }
    res.writeHead(200, Object.assign({ 'Content-Type': m[3] === 'json' ? 'application/json' : IMG_MIME[m[3]], 'Cache-Control': cache, 'Access-Control-Allow-Origin': '*' }, HEAD)); res.end(body);
  });
  return true;
}
const NW = require('./lib/network.js');
const FOUNDER = () => require('./lib/founder.js').current(DATA());
const gnOf = (mint) => G.genomeFromMint(mint, { founder: !!FOUNDER() && mint === FOUNDER() }); // the pad's own flagship coin, shown on the home page
const community = require('./lib/community.js');
const ctxFor = () => ({ json, DATA, jobByMint, pathOf, readProgress, readWitness, recentTxs: (a, t) => (module.exports.recentFn || ((x, y) => chain().then((c) => c.recentTxs(x, y))))(a, t), getTx: (sig) => (module.exports.txFn || ((x) => chain().then((c) => c.getTx(x))))(sig), holdingOf: (mint, owner) => (module.exports.holdingFn || ((m, o) => chain().then((c) => c.holdingOf(m, o))))(mint, owner) });
let lib; const chain = () => (lib = lib || import('./lib/chain.mjs'));
const server = http.createServer((req, res) => {
  var p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400, HEAD); return res.end('Bad request'); }
  let mm = (req.method === 'GET') && p.match(/^\/creature\/([1-9A-HJ-NP-Za-km-z]{32,44})\.svg$/);
  if (mm) {
    const job = jobByMint(mm[1]), pd = pathOf(job), st = job ? stageOf(job) : Math.max(0, Math.min(9, +new URL(req.url, 'http://x').searchParams.get('s') || 0));
    res.writeHead(200, Object.assign({ 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=30', 'Access-Control-Allow-Origin': '*' }, HEAD));
    return res.end(G.creatureSvg(gnOf(mm[1]), G.formFor(st, pd ? pd.stages.length : 4), { bg: true, size: 512 }));
  }
  mm = (req.method === 'GET') && p.match(/^\/api\/coin\/([1-9A-HJ-NP-Za-km-z]{32,44})$/);
  if (mm) {
    const job = jobByMint(mm[1]); if (!job) return json(res, 404, { error: 'This server is not watching that coin.' });
    const pr = readProgress(job.id) || {}, pd = pathOf(job);
    let md = {}; try { md = JSON.parse(fs.readFileSync(path.join(META(), String(job.metaId || '') + '.json'), 'utf8')); } catch (e) { /* older coins have none */ }
    return json(res, 200, { founder: job.mint === FOUNDER(), meta: { description: md.description || '', website: md.website || '', twitter: md.twitter || '', telegram: md.telegram || '', hasImage: !!md.image && md.evolving === false }, job: { mint: job.mint, pool: job.pool, name: job.name, symbol: job.symbol, pathId: job.pathId, createdAt: job.createdAt }, path: pd, witnesses: Object.fromEntries(Object.entries(readWitness(job.id)).map(([k, w]) => [k, { t: w.t, count: w.count, holders: (w.holders || []).slice(0, 12).map((h) => h.owner) }])), progress: { state: pr.state || { stage: 0, expressedAt: [0] }, events: pr.events || [], samples: (pr.samples || []).slice(-60), lastError: pr.lastError || null, lastReason: pr.lastReason || null } });
  }
  if (req.method === 'GET' && (p === '/launch' || p === '/how')) { p = p + '.html'; }
  if (req.method === 'GET' && /^\/coin\/[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(p)) { p = '/coin.html'; }
  if ((p.startsWith('/api/auth/') || p.startsWith('/api/room/') || p.startsWith('/api/drop/') || p.startsWith('/api/vote/')) && community.handle(req, res, p, ctxFor()) !== false) return;
  if (p === '/api/feed' && req.method === 'GET') {
    const items = [];
    for (const j of Object.values(readJobs())) {
      const pr = readProgress(j.id), pd = pathOf(j);
      items.push({ t: Math.floor(j.createdAt / 1000), kind: 'born', mint: j.mint, name: j.name, symbol: j.symbol, stage: 0, stageName: pd ? pd.stages[0].name : 'Base' });
      for (const e of (pr && pr.events) || []) items.push({ t: e.t, kind: 'mutated', mint: j.mint, name: j.name, symbol: j.symbol, stage: e.stage, stageName: e.name, cap: e.cap });
    }
    items.sort((a, b) => b.t - a.t); return json(res, 200, { items: items.slice(0, 30) });
  }
  mm = (req.method === 'GET') && p.match(/^\/card\/([1-9A-HJ-NP-Za-km-z]{32,44})\/(\d)\.svg$/);
  if (mm) {
    const job = jobByMint(mm[1]), st = +mm[2], pd = pathOf(job); if (!job || !pd || st >= pd.stages.length) { res.writeHead(404, HEAD); return res.end('Not found'); }
    const pr = readProgress(job.id) || {}, reached = pr.state && pr.state.stage >= st, ev = (pr.events || []).find((e) => e.stage === st), wit = readWitness(job.id)[st], stg = pd.stages[st];
    const creature = G.creatureSvg(gnOf(job.mint), G.formFor(st, pd.stages.length)).replace('<svg ', '<svg x="50" y="70" width="500" height="490" ');
    const line = (y, size, fill, txt, extra) => '<text x="620" y="' + y + '" font-family="Helvetica, Arial, sans-serif" font-size="' + size + '" fill="' + fill + '" ' + (extra || '') + '>' + escx(txt) + '</text>';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#07050f"/><stop offset="1" stop-color="#140a2e"/></linearGradient><linearGradient id="gv" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#39ff88"/><stop offset="1" stop-color="#9d5cff"/></linearGradient></defs>' +
      '<rect width="1200" height="630" fill="url(#bg)"/><rect x="20" y="20" width="1160" height="590" rx="22" fill="none" stroke="#2a1f4d" stroke-width="2"/>' + creature +
      line(150, 26, '#39ff88', (reached ? 'MUTATED' : 'NEXT MUTATION'), 'letter-spacing="6" font-weight="700"') +
      line(250, 92, '#ffffff', '$' + job.symbol.toUpperCase(), 'font-weight="700"') +
      '<rect x="620" y="285" width="420" height="8" rx="4" fill="url(#gv)"/>' +
      line(360, 50, '#d9ccff', stg.name, 'font-weight="700"') +
      line(412, 30, '#9aa0c8', (st ? 'Reached at ' + stg.threshold + ' SOL market cap' : 'Launched'), '') +
      line(462, 26, '#7a7fa8', stg.unlock.title, '') +
      (wit ? line(512, 26, '#39ff88', wit.count + ' witness' + (wit.count === 1 ? '' : 'es') + ' holding at the moment', '') : '') +
      line(584, 24, '#9d5cff', 'MUTANT  ·  tokens that evolve  ·  ' + NW.network(), 'letter-spacing="3" font-weight="700"') + '</svg>';
    res.writeHead(200, Object.assign({ 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=60', 'Access-Control-Allow-Origin': '*' }, HEAD)); return res.end(svg);
  }
  if (p === '/api/coins' && req.method === 'GET') {
    const dir = process.env.DATA_DIR || path.join(__dirname, 'data'); let jobs = {};
    try { jobs = JSON.parse(fs.readFileSync(path.join(dir, 'jobs.json'), 'utf8')); } catch (e) {}
    const coins = Object.values(jobs).sort((a, b) => (b.mint === FOUNDER()) - (a.mint === FOUNDER()) || b.createdAt - a.createdAt).slice(0, 60).map((j) => {
      let pr = null; try { pr = JSON.parse(fs.readFileSync(path.join(dir, 'progress', j.id + '.json'), 'utf8')); } catch (e) {}
      const last = pr && pr.samples && pr.samples[pr.samples.length - 1];
      return { founder: j.mint === FOUNDER(), id: j.id, mint: j.mint, name: j.name, symbol: j.symbol, form: formOf(j), stage: pr && pr.state ? pr.state.stage : 0, cap: last ? last.cap : null, error: pr ? pr.lastError || null : 'tracker has not started', note: pr ? pr.lastReason : null };
    });
    return json(res, 200, { coins });
  }
  if (p === '/api/config' && req.method === 'GET') {
    // The browser needs the platform account (PLATFORM_ID) and, optionally, a private devnet RPC. No platform yet means the owner can create one from the page.
    return json(res, 200, { platform: process.env.PLATFORM_ID || null, rpc: NW.rpcPublic(), publicUrl: process.env.PUBLIC_URL || null, founder: FOUNDER(), network: NW.network(), platformAdmin: process.env.PLATFORM_ADMIN || null, raiseSol: NW.network() === 'mainnet' ? NW.MAINNET_RAISE() : 3, fixedRaise: NW.network() === 'mainnet', defaultPath: NW.defaultPath(), paths: NW.livePaths().map((x) => ({ id: x.id, name: x.name, holdSeconds: x.holdSeconds, thresholds: x.stages.map((s) => s.threshold) })) });
  }
  if (p === '/api/metadata' && req.method === 'POST') return createMetadata(req, res);
  if (p === '/api/launch' && req.method === 'POST') return launchApi(req, res);
  if (req.method === 'GET' && serveMeta(p, req, res)) return;
  if (p === '/api/register' && req.method === 'POST') {
    let body = ''; req.on('data', (d) => { body += d; if (body.length > 2000) req.destroy(); });
    return req.on('end', () => { let a; try { a = JSON.parse(body); } catch (e) { return json(res, 400, { error: 'bad json' }); }
      chain().then((d) => d.register(a)).then((r) => json(res, 200, { ok: true, id: r.job.id, founder: !!r.founder })).catch((e) => json(res, 400, { error: String(e.message || e) })); });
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
    const ext = path.extname(file), media = ext === '.mp4' || ext === '.webm' || ext === '.jpg', cache = media ? 'public, max-age=3600' : 'no-cache';
    // Safari only plays a video if the server answers byte-range requests.
    const rg = media && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (rg && (rg[1] || rg[2])) {
      const size = data.length, start = rg[1] === '' ? Math.max(0, size - +rg[2]) : +rg[1], end = rg[1] === '' || rg[2] === '' ? size - 1 : Math.min(+rg[2], size - 1);
      if (start > end || start >= size) { res.writeHead(416, Object.assign({ 'Content-Range': 'bytes */' + size }, HEAD)); return res.end(); }
      res.writeHead(206, Object.assign({ 'Content-Type': TYPES[ext], 'Cache-Control': cache, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + start + '-' + end + '/' + size, 'Content-Length': end - start + 1 }, HEAD));
      return res.end(req.method === 'HEAD' ? undefined : data.subarray(start, end + 1));
    }
    res.writeHead(200, Object.assign({ 'Content-Type': TYPES[ext], 'Cache-Control': cache }, media ? { 'Accept-Ranges': 'bytes' } : {}, HEAD));
    res.end(req.method === 'HEAD' ? undefined : data);
  });
});
if (require.main === module) server.listen(PORT, '0.0.0.0', () => { console.log('Mutant on ' + PORT); chain().then((d) => d.resume()).catch((e) => console.error('resume failed:', e.message)); });
module.exports = server;
