'use strict';
const assert = require('assert'), http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const E = require('../sim/evolution.js'), { createCrank, fileStore, memoryStore, safeId } = require('../crank/crank.js'), { mockSource, scriptedSource } = require('../crank/sources.js');
let pass = 0, fail = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, '-', e.message); } };
const pathDef = E.loadPaths().find((p) => p.id === 'devnet-test');
const run = (scenario, store, id) => { const c = createCrank({ id: id || 'x', pathDef, source: mockSource(scenario), store: store || memoryStore() }); for (let s = 0; s <= 3000; s += 30) c.tick(s); return c; };

(async () => {
  await t('honest climb evolves through every stage', () => { const c = run('honest'); assert.strictEqual(c.progress().stage, 3); assert.strictEqual(c.progress().events.length, 3); });
  await t('stages arrive no sooner than the hold window after the threshold is crossed', () => {
    const ev = run('honest').progress().events; assert(ev[0].t >= 300); assert(ev[1].t - ev[0].t >= 0);
  });
  await t('a short huge pump evolves nothing', () => assert.strictEqual(run('pump').progress().stage, 0));
  await t('thin liquidity evolves nothing', () => { const p = run('thin').progress(); assert.strictEqual(p.stage, 0); assert.match(p.lastReason, /liquidity/); });
  await t('a dark price feed delays evolution but does not skip the rule', () => {
    const honest = run('honest').progress().events[0].t, gap = run('gap').progress().events[0].t; assert(gap > honest);
  });
  await t('the fast path evolves through every stage much sooner than the test path', () => {
    const fast = createCrank({ id: 'f', pathDef: E.loadPaths().find((p) => p.id === 'devnet-fast'), source: mockSource('honest'), store: memoryStore() });
    for (let s = 0; s <= 3000; s += 15) fast.tick(s);
    assert.strictEqual(fast.progress().stage, 3); assert(fast.progress().events[2].t < run('honest').progress().events[2].t);
  });
  await t('an async price source works with tickAsync, and tick refuses it instead of silently reading nothing', async () => {
    const src = { read: async () => ({ cap: 3, liquidity: 2 }) };
    const c = createCrank({ id: 'as', pathDef, source: src, store: memoryStore() });
    assert.throws(() => c.tick(0), /tickAsync/);
    const p = await c.tickAsync(0); assert.strictEqual(p.sampleCount, 1); assert.strictEqual(p.lastError, null); assert.strictEqual(p.lastCap, 3);
    const bad = createCrank({ id: 'as2', pathDef, source: { read: async () => { throw new Error('rpc down'); } }, store: memoryStore() });
    assert.strictEqual((await bad.tickAsync(0)).lastError, 'rpc down');
  });
  await t('a crash after a stage does not undo it', () => assert.strictEqual(run('crash').progress().stage, 1));
  await t('old samples are pruned so the file stays small', () => { const c = run('honest'); assert(c.data.samples.length <= 25, 'kept ' + c.data.samples.length); });
  await t('an erroring source is recorded and does not crash or add samples', () => {
    const c = createCrank({ id: 'err', pathDef, source: { read: () => { throw new Error('rpc down'); } }, store: memoryStore() });
    const p = c.tick(0); assert.strictEqual(p.lastError, 'rpc down'); assert.strictEqual(p.sampleCount, 0);
  });
  await t('garbage readings (NaN) are ignored', () => {
    const c = createCrank({ id: 'nan', pathDef, source: { read: () => ({ cap: NaN, liquidity: 1 }) }, store: memoryStore() }); assert.strictEqual(c.tick(0).sampleCount, 0);
  });
  await t('progress survives a restart (file store)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-')), store = fileStore(dir);
    const a = createCrank({ id: 'tok', pathDef, source: mockSource('honest'), store }); for (let s = 0; s <= 1500; s += 30) a.tick(s);
    const stage = a.progress().stage; assert(stage >= 1);
    const b = createCrank({ id: 'tok', pathDef, source: mockSource('honest'), store }); assert.strictEqual(b.progress().stage, stage);
  });
  await t('ids cannot escape the data directory', () => { assert.throws(() => safeId('../x')); assert.throws(() => safeId('a/b')); });
  await t('progress endpoint serves the file and rejects bad ids', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-')); process.env.DATA_DIR = dir;
    const c = createCrank({ id: 'demo', pathDef, source: mockSource('honest'), store: fileStore(path.join(dir, 'progress')) }); for (let s = 0; s <= 1500; s += 30) c.tick(s);
    const server = require('../server.js'); await new Promise((r) => server.listen(0, r)); const port = server.address().port;
    const get = (u) => new Promise((r) => http.get({ port, path: u }, (res) => { let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => r({ s: res.statusCode, b })); }));
    const ok = await get('/api/progress/demo'); assert.strictEqual(ok.s, 200); assert(JSON.parse(ok.b).state.stage >= 1);
    assert.strictEqual((await get('/api/progress/nope')).s, 404); assert.strictEqual((await get('/api/progress/..%2Fsecret')).s, 404);
    server.close();
  });
  await t('config endpoint reports the platform from PLATFORM_ID and holds no key', async () => {
    process.env.PLATFORM_ID = 'PlatformAddr111'; const server = require('../server.js'); await new Promise((r) => server.listen(0, r)); const port = server.address().port;
    const get = (u) => new Promise((r) => http.get({ port, path: u }, (res) => { let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => r({ s: res.statusCode, b })); }));
    const c = await get('/api/config'); assert.strictEqual(c.s, 200); assert.strictEqual(JSON.parse(c.b).platform, 'PlatformAddr111');
    assert.strictEqual((await get('/api/test/status')).s, 404); delete process.env.PLATFORM_ID; assert.strictEqual(JSON.parse((await get('/api/config')).b).platform, null);
    const bad = await new Promise((r) => { const q = http.request({ port, path: '/api/register', method: 'POST' }, (res) => { res.resume(); res.on('end', () => r(res.statusCode)); }); q.end('not json'); }); assert.strictEqual(bad, 400);
    server.close();
  });
  await t('metadata endpoint stores a coin, rejects fake images, and serves the JSON', async () => {
    process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-')); const server = require('../server.js'); await new Promise((r) => server.listen(0, r)); const port = server.address().port;
    const call = (m, u, b) => new Promise((r) => { const q = http.request({ port, path: u, method: m, headers: { host: 'x.test' } }, (res) => { let t = ''; res.on('data', (d) => (t += d)); res.on('end', () => r({ s: res.statusCode, b: t })); }); q.end(b); });
    const ok = await call('POST', '/api/metadata', JSON.stringify({ name: 'A', symbol: 'B' })); assert.strictEqual(ok.s, 201);
    const meta = JSON.parse(ok.b); assert.match(meta.uri, /\/metadata\/[a-f0-9]{16}\.json$/);
    const got = await call('GET', new URL(meta.uri).pathname); assert.strictEqual(got.s, 200); assert.strictEqual(JSON.parse(got.b).symbol, 'B');
    assert.strictEqual((await call('POST', '/api/metadata', JSON.stringify({ name: 'A', symbol: 'B', image: 'data:image/png;base64,AAAA' }))).s, 400);
    assert.strictEqual((await call('POST', '/api/metadata', JSON.stringify({ name: '', symbol: '' }))).s, 400);
    assert.strictEqual((await call('GET', '/metadata/../../etc.json')).s, 404);
    const png = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]).toString('base64');
    const withImg = await call('POST', '/api/metadata', JSON.stringify({ name: 'A', symbol: 'B', image: png })); assert.strictEqual(withImg.s, 201);
    assert.strictEqual((await call('GET', new URL(JSON.parse(withImg.b).image).pathname)).s, 200); server.close(); delete process.env.DATA_DIR;
  });
  await t('genome is stable per mint, differs between mints, and the coin endpoints use it', async () => {
    const G = require('../public/genome.js'), M1 = 'ENU69GjmdEQRCNZQxh3HaTgMfeGBGgtuUyWoCbQztYWt', M2 = 'So11111111111111111111111111111111111111112';
    assert.deepStrictEqual(G.genomeFromMint(M1), G.genomeFromMint(M1)); assert.notDeepStrictEqual(G.genomeFromMint(M1), G.genomeFromMint(M2));
    assert.strictEqual(G.formFor(0, 4), 0); assert.strictEqual(G.formFor(3, 4), 4); assert.strictEqual(G.formFor(2, 5), 2);
    assert.notStrictEqual(G.creatureSvg(G.genomeFromMint(M1), 0), G.creatureSvg(G.genomeFromMint(M1), 4));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-')); process.env.DATA_DIR = dir; fs.mkdirSync(path.join(dir, 'progress'), { recursive: true }); fs.mkdirSync(path.join(dir, 'meta'), { recursive: true });
    const id = M1.slice(0, 12), metaId = 'abcdef0123456789';
    fs.writeFileSync(path.join(dir, 'jobs.json'), JSON.stringify({ [id]: { id, mint: M1, pool: 'P'.repeat(44), name: 'T', symbol: 'TT', pathId: 'devnet-fast', metaId, createdAt: 1 } }));
    fs.writeFileSync(path.join(dir, 'progress', id + '.json'), JSON.stringify({ id, pathId: 'devnet-fast', state: { stage: 2, expressedAt: [0, 5, 9] }, samples: [{ t: 1, cap: 6, liquidity: 1 }], events: [], lastReason: 'x' }));
    fs.writeFileSync(path.join(dir, 'meta', metaId + '.json'), JSON.stringify({ name: 'T', symbol: 'TT', description: '', image: 'http://x/favicon.svg', evolving: true }));
    const server = require('../server.js'); await new Promise((r) => server.listen(0, r)); const port = server.address().port;
    const get = (u) => new Promise((r) => http.get({ port, path: u, headers: { host: 'x.test' } }, (res) => { let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => r({ s: res.statusCode, b, h: res.headers })); }));
    const svg = await get('/creature/' + M1 + '.svg'); assert.strictEqual(svg.s, 200); assert.match(svg.h['content-type'], /svg/); assert(svg.b.includes('form 4 of 5'), 'stage 2 of 4 is form 3 of 5 (index 3)');
    const api = JSON.parse((await get('/api/coin/' + M1)).b); assert.strictEqual(api.progress.state.stage, 2); assert.strictEqual(api.path.id, 'devnet-fast');
    assert.strictEqual((await get('/api/coin/' + M2)).s, 404); assert.strictEqual((await get('/coin/' + M1)).s, 200);
    const meta = JSON.parse((await get('/metadata/' + metaId + '.json')).b); assert.match(meta.image, /\/creature\/ENU69.*\.svg\?s=2$/); assert(meta.attributes.some((a) => a.trait_type === 'Stage' && a.value === 'Mutation II')); assert.strictEqual(meta.evolving, undefined);
    const list = JSON.parse((await get('/api/coins')).b); assert.strictEqual(list.coins[0].form, 3);
    server.close(); delete process.env.DATA_DIR;
  });
  await t('mutation hook fires once per mutation and a failing hook does not stop the crank', async () => {
    const seen = [], pd = E.loadPaths().find((p) => p.id === 'devnet-fast');
    const c = createCrank({ id: 'h', pathDef: pd, source: mockSource('honest'), store: memoryStore(), onEvolve: (ev) => { seen.push(ev.stage); throw new Error('hook broke'); } });
    for (let s = 0; s <= 3000; s += 15) c.tick(s);
    assert.deepStrictEqual(seen, [1, 2, 3]); assert.strictEqual(c.progress().stage, 3);
  });
  await t('feed, card and witnesses are served from what the crank saved', async () => {
    const G = require('../public/genome.js'), M = 'ENU69GjmdEQRCNZQxh3HaTgMfeGBGgtuUyWoCbQztYWt', id = M.slice(0, 12);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-')); process.env.DATA_DIR = dir; for (const d of ['progress', 'witness']) fs.mkdirSync(path.join(dir, d), { recursive: true });
    fs.writeFileSync(path.join(dir, 'jobs.json'), JSON.stringify({ [id]: { id, mint: M, pool: 'P'.repeat(44), name: 'Test <b>', symbol: 'TMUT', pathId: 'devnet-fast', createdAt: 5000 } }));
    fs.writeFileSync(path.join(dir, 'progress', id + '.json'), JSON.stringify({ id, state: { stage: 2, expressedAt: [0, 7, 9] }, samples: [{ t: 9, cap: 6, liquidity: 1 }], events: [{ t: 7, stage: 1, name: 'Mutation I', cap: 2.4 }, { t: 9, stage: 2, name: 'Mutation II', cap: 5.7 }] }));
    fs.writeFileSync(path.join(dir, 'witness', id + '.json'), JSON.stringify({ 1: { stage: 1, name: 'Mutation I', t: 7, count: 3, holders: [{ owner: 'W1', amount: '5' }] } }));
    const server = require('../server.js'); await new Promise((r) => server.listen(0, r)); const port = server.address().port;
    const get = (u) => new Promise((r) => http.get({ port, path: u }, (res) => { let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => r({ s: res.statusCode, b })); }));
    const feed = JSON.parse((await get('/api/feed')).b).items; assert.strictEqual(feed.length, 3); assert.strictEqual(feed[0].stageName, 'Mutation II'); assert.strictEqual(feed[2].kind, 'born');
    const card = await get('/card/' + M + '/1.svg'); assert.strictEqual(card.s, 200); assert(card.b.includes('$TMUT') && card.b.includes('3 witnesses') && card.b.includes('Mutation I')); assert(!card.b.includes('<b>'), 'names are escaped');
    assert.strictEqual((await get('/card/' + M + '/9.svg')).s, 404);
    const coin = JSON.parse((await get('/api/coin/' + M)).b); assert.strictEqual(coin.witnesses[1].count, 3);
    server.close(); delete process.env.DATA_DIR;
  });
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
