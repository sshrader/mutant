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
  await t('rules: the drop needs both snapshots and uses the smaller balance; votes are weighted by snapshot balance', () => {
    const R = require('../lib/rules.js'), s1 = { holders: [{ owner: 'A', amount: '100' }, { owner: 'B', amount: '50' }] }, s2 = { holders: [{ owner: 'A', amount: '40' }, { owner: 'C', amount: '999' }, { owner: 'B', amount: '60' }] };
    assert.strictEqual(R.dropLedger(s1, null).ready, false); const led = R.dropLedger(s1, s2);
    assert.strictEqual(led.eligible, 2); assert.strictEqual(led.totalWeight, '90'); assert.strictEqual(led.entries[0].owner, 'B'); assert.strictEqual(led.entries[0].weight, '50'); assert(!led.entries.some((e) => e.owner === 'C'), 'a buyer after Phase 1 earns nothing');
    const o = [{ id: 'x', label: 'X' }, { id: 'y', label: 'Y' }], tl = R.tally(o, { A: { option: 'x' }, B: { option: 'y' }, Z: { option: 'x' }, A2: { option: 'nope' } }, s1);
    assert.strictEqual(tl.options[0].weight, '100'); assert.strictEqual(tl.options[1].weight, '50'); assert.strictEqual(tl.totalWeight, '150'); assert.strictEqual(tl.options[0].count, 1);
  });
  await t('wallet sign-in, holder room, drop ledger and vote work end to end', async () => {
    const A = require('../lib/auth.js'), c = require('crypto'), M = 'ENU69GjmdEQRCNZQxh3HaTgMfeGBGgtuUyWoCbQztYWt', id = M.slice(0, 12), now = Math.floor(Date.now() / 1000);
    const mk = () => { const k = c.generateKeyPairSync('ed25519'); return { k, owner: A.b58encode(k.publicKey.export({ format: 'der', type: 'spki' }).subarray(12)) }; };
    const me = mk(), other = mk(), broke = mk();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-')); process.env.DATA_DIR = dir; for (const d of ['progress', 'witness']) fs.mkdirSync(path.join(dir, d), { recursive: true });
    fs.writeFileSync(path.join(dir, 'jobs.json'), JSON.stringify({ [id]: { id, mint: M, pool: 'P'.repeat(44), name: 'T', symbol: 'TT', pathId: 'devnet-fast', createdAt: 1 } }));
    fs.writeFileSync(path.join(dir, 'progress', id + '.json'), JSON.stringify({ id, state: { stage: 3, expressedAt: [0, 1, 2, 3] }, samples: [], events: [{ t: now - 30, stage: 3, name: 'Mutation III', cap: 11 }] }));
    const snap = (a) => ({ holders: a }); fs.writeFileSync(path.join(dir, 'witness', id + '.json'), JSON.stringify({ 1: snap([{ owner: me.owner, amount: '100' }]), 2: snap([{ owner: me.owner, amount: '80' }, { owner: other.owner, amount: '5' }]), 3: snap([{ owner: me.owner, amount: '70' }]) }));
    const server = require('../server.js'); server.holdingFn = async (m, o) => (o === broke.owner ? '0' : '100'); await new Promise((r) => server.listen(0, r)); const port = server.address().port;
    const call = (m, u, b, tok) => new Promise((r) => { const q = http.request({ port, path: u, method: m, headers: tok ? { authorization: 'Bearer ' + tok } : {} }, (res) => { let x = ''; res.on('data', (d) => (x += d)); res.on('end', () => r({ s: res.statusCode, b: x ? JSON.parse(x) : null })); }); q.end(b ? JSON.stringify(b) : undefined); });
    const login = async (w, tamper) => { const ch = (await call('POST', '/api/auth/challenge', { mint: M, owner: w.owner })).b, sig = c.sign(null, Buffer.from(tamper ? ch.message + 'x' : ch.message), w.k.privateKey).toString('base64'); return call('POST', '/api/auth/login', { mint: M, owner: w.owner, nonce: ch.nonce, signature: sig }); };
    assert.strictEqual((await login(me, true)).s, 401); assert.strictEqual((await login(broke)).s, 403);
    const ok = await login(me); assert.strictEqual(ok.s, 200); const tok = ok.b.token, tok2 = (await login(other)).b.token;
    const replay = await call('POST', '/api/auth/login', { mint: M, owner: me.owner, nonce: 'abc', signature: 'AAAA' }); assert.strictEqual(replay.s, 400);
    assert.strictEqual((await call('GET', '/api/room/' + M)).s, 401); assert.strictEqual((await call('GET', '/api/room/' + M, null, tok.slice(0, -2) + 'zz')).s, 401);
    assert.strictEqual((await call('POST', '/api/room/' + M, { text: 'hello holders' }, tok)).s, 200); assert.strictEqual((await call('POST', '/api/room/' + M, { text: 'again' }, tok)).s, 429);
    const room = await call('GET', '/api/room/' + M, null, tok); assert.strictEqual(room.b.messages[0].text, 'hello holders'); assert(!room.b.messages[0].from.includes(me.owner));
    const drop = await call('GET', '/api/drop/' + M, null, tok); assert.strictEqual(drop.b.ready, true); assert.strictEqual(drop.b.eligible, 1); assert.strictEqual(drop.b.you.share, 100); assert.strictEqual(drop.b.pool.funded, false);
    const v0 = await call('GET', '/api/vote/' + M); assert.strictEqual(v0.b.open, true); assert.strictEqual(v0.b.options.length, 3);
    assert.strictEqual((await call('POST', '/api/vote/' + M, { option: 'burn' })).s, 401); assert.strictEqual((await call('POST', '/api/vote/' + M, { option: 'burn' }, tok2)).s, 403, 'not in the Phase 3 snapshot');
    assert.strictEqual((await call('POST', '/api/vote/' + M, { option: 'nope' }, tok)).s, 400); assert.strictEqual((await call('POST', '/api/vote/' + M, { option: 'burn' }, tok)).s, 200);
    const v1 = await call('GET', '/api/vote/' + M, null, tok); assert.strictEqual(v1.b.yours, 'burn'); assert.strictEqual(v1.b.options[0].weight, '70'); assert.strictEqual(v1.b.options[0].pct, 100);
    fs.writeFileSync(path.join(dir, 'progress', id + '.json'), JSON.stringify({ id, state: { stage: 3, expressedAt: [0, 1, 2, 3] }, samples: [], events: [{ t: now - 100000, stage: 3, name: 'Mutation III', cap: 11 }] }));
    assert.strictEqual((await call('POST', '/api/vote/' + M, { option: 'holders' }, tok)).s, 403, 'closed after the window');
    server.close(); delete process.env.DATA_DIR; delete server.holdingFn;
  });
  await t('drop planner splits by weight, drops dust wallets and batches transfers', () => {
    const R = require('../lib/rules.js'), mk = (n, w) => ({ owner: 'W' + n, weight: String(w) });
    const a = R.planDrop([mk(1, 75), mk(2, 25)], 100000000); assert.strictEqual(a.transfers[0].lamports, 75000000); assert.strictEqual(a.transfers[1].lamports, 25000000); assert.strictEqual(a.paid, 100000000);
    const b = R.planDrop([mk(1, 999), mk(2, 1)], 10000000); assert.strictEqual(b.recipients, 1, 'a wallet whose share is under 0.001 SOL is left out'); assert.strictEqual(b.skipped, 1); assert.strictEqual(b.paid, 10000000, 'the rest is shared among those who remain');
    const many = R.planDrop(Array.from({ length: 40 }, (_, i) => mk(i, 10)), 400000000); assert.strictEqual(many.batches.length, 3); assert(many.batches.every((x) => x.length <= 15)); assert(many.paid <= 400000000);
    assert.strictEqual(R.planDrop([mk(1, 5)], 500).recipients, 0);
  });
  await t('drop payments are planned, checked against the chain and recorded once', async () => {
    const A = require('../lib/auth.js'), c = require('crypto'), M = 'ENU69GjmdEQRCNZQxh3HaTgMfeGBGgtuUyWoCbQztYWt', id = M.slice(0, 12);
    const mk = () => { const k = c.generateKeyPairSync('ed25519'); return { k, owner: A.b58encode(k.publicKey.export({ format: 'der', type: 'spki' }).subarray(12)) }; };
    const me = mk(), other = mk(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-')); process.env.DATA_DIR = dir; for (const d of ['progress', 'witness']) fs.mkdirSync(path.join(dir, d), { recursive: true });
    fs.writeFileSync(path.join(dir, 'jobs.json'), JSON.stringify({ [id]: { id, mint: M, pool: 'P'.repeat(44), name: 'T', symbol: 'TT', pathId: 'devnet-fast', createdAt: 1 } }));
    fs.writeFileSync(path.join(dir, 'progress', id + '.json'), JSON.stringify({ id, state: { stage: 2, expressedAt: [0, 1, 2] }, samples: [], events: [] }));
    const A1 = mk(), B1 = mk(), h = (o, n) => ({ owner: o, amount: String(n) });
    fs.writeFileSync(path.join(dir, 'witness', id + '.json'), JSON.stringify({ 1: { holders: [h(me.owner, 300), h(A1.owner, 100)] }, 2: { holders: [h(me.owner, 300), h(A1.owner, 100), h(B1.owner, 50)] } }));
    const server = require('../server.js'); server.holdingFn = async () => '100'; const txs = {}; server.txFn = async (sig) => txs[sig] || null;
    await new Promise((r) => server.listen(0, r)); const port = server.address().port;
    const call = (m, u, b, tok) => new Promise((r) => { const q = http.request({ port, path: u, method: m, headers: tok ? { authorization: 'Bearer ' + tok } : {} }, (res) => { let x = ''; res.on('data', (d) => (x += d)); res.on('end', () => r({ s: res.statusCode, b: x ? JSON.parse(x) : null })); }); q.end(b ? JSON.stringify(b) : undefined); });
    const login = async (w) => { const ch = (await call('POST', '/api/auth/challenge', { mint: M, owner: w.owner })).b; return (await call('POST', '/api/auth/login', { mint: M, owner: w.owner, nonce: ch.nonce, signature: c.sign(null, Buffer.from(ch.message), w.k.privateKey).toString('base64') })).b.token; };
    const tok = await login(me), tokO = await login(other), sigOf = (n) => A.b58encode(c.createHash('sha512').update('sig' + n).digest());
    const tx = (funder, transfers, err) => ({ meta: { err: err || null }, transaction: { message: { accountKeys: [{ pubkey: funder, signer: true }], instructions: transfers.map((t) => ({ program: 'system', parsed: { type: 'transfer', info: { source: funder, destination: t.to, lamports: t.lamports } } })) } } });
    assert.strictEqual((await call('POST', '/api/drop/' + M + '/plan', { lamports: 100000000 })).s, 401);
    assert.strictEqual((await call('POST', '/api/drop/' + M + '/plan', { lamports: 1000 }, tok)).s, 400);
    const plan = await call('POST', '/api/drop/' + M + '/plan', { lamports: 100000000 }, tok); assert.strictEqual(plan.s, 200); assert.strictEqual(plan.b.recipients, 2, 'B1 joined only at Phase 2 so is not eligible'); assert.strictEqual(plan.b.batches.length, 1);
    const tr = plan.b.batches[0].transfers; assert.strictEqual(tr[0].to, me.owner); assert.strictEqual(tr[0].lamports, 75000000); assert(!tr.some((x) => x.to === B1.owner));
    const rec = (who, sig, extra) => call('POST', '/api/drop/' + M + '/record', Object.assign({ id: plan.b.id, batch: 0, signature: sig }, extra), who);
    assert.strictEqual((await rec(tok, sigOf(1))).s, 404, 'chain does not know it yet');
    txs[sigOf(2)] = tx(me.owner, [{ to: me.owner, lamports: 75000000 }]); assert.strictEqual((await rec(tok, sigOf(2))).s, 400, 'missing a transfer');
    txs[sigOf(3)] = tx(me.owner, [{ to: me.owner, lamports: 75000000 }, { to: A1.owner, lamports: 26000000 }]); assert.strictEqual((await rec(tok, sigOf(3))).s, 400, 'wrong amount');
    txs[sigOf(4)] = tx(me.owner, tr, { InstructionError: [0, 'x'] }); assert.strictEqual((await rec(tok, sigOf(4))).s, 400, 'failed on chain');
    txs[sigOf(5)] = tx(other.owner, tr); assert.strictEqual((await rec(tok, sigOf(5))).s, 400, 'paid by someone else');
    txs[sigOf(6)] = tx(me.owner, tr); assert.strictEqual((await rec(tokO, sigOf(6))).s, 403, 'only the planner records it');
    const ok = await rec(tok, sigOf(6)); assert.strictEqual(ok.s, 200); assert.strictEqual(ok.b.paid, 1);
    assert.strictEqual((await rec(tok, sigOf(6))).b.already, true);
    const list = await call('GET', '/api/drop/' + M, null, tok); assert.strictEqual(list.b.pool.funded, true); assert.strictEqual(list.b.drops[0].paid, 1); assert.strictEqual(list.b.drops[0].mine, true); assert(!JSON.stringify(list.b).includes(A1.owner), 'full addresses stay off the public list');
    const plan2 = await call('POST', '/api/drop/' + M + '/plan', { lamports: 100000000 }, tok); txs[sigOf(6)] = tx(me.owner, plan2.b.batches[0].transfers);
    const reuse = await call('POST', '/api/drop/' + M + '/record', { id: plan2.b.id, batch: 0, signature: sigOf(6) }, tok); assert.strictEqual(reuse.s, 400, 'one transaction cannot pay two drops');
    // A wallet may add its own instructions; a landed but unrecorded payment is found again and never paid twice.
    const pr = { programId: 'ComputeBudget111111111111111111111111111111' }, lh = { programId: 'L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95' }, evil = { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' };
    const plan3 = await call('POST', '/api/drop/' + M + '/plan', { lamports: 100000000 }, tok), t3 = plan3.b.batches[0].transfers, base = tx(me.owner, t3);
    txs[sigOf(7)] = JSON.parse(JSON.stringify(base)); txs[sigOf(7)].transaction.message.instructions.unshift(pr); txs[sigOf(7)].transaction.message.instructions.push(lh);
    txs[sigOf(8)] = JSON.parse(JSON.stringify(base)); txs[sigOf(8)].transaction.message.instructions.push(evil);
    const rec3 = (sig) => call('POST', '/api/drop/' + M + '/record', { id: plan3.b.id, batch: 0, signature: sig }, tok);
    const bad = await rec3(sigOf(8)); assert.strictEqual(bad.s, 400); assert(/another program/.test(bad.b.error), 'a foreign instruction is refused and named');
    server.recentFn = async () => { throw new Error('rpc down'); }; assert.strictEqual((await call('POST', '/api/drop/' + M + '/record', { id: plan3.b.id, resume: true }, tok)).s, 502, 'if the chain cannot be checked, nothing is offered to send');
    server.recentFn = async () => [{ sig: sigOf(8), tx: txs[sigOf(8)] }, { sig: sigOf(7), tx: txs[sigOf(7)] }];
    const resumed = await call('POST', '/api/drop/' + M + '/record', { id: plan3.b.id, resume: true }, tok); assert.strictEqual(resumed.b.batches[0].sig, sigOf(7), 'the earlier payment is matched, so nothing is left to send');
    server.close(); delete process.env.DATA_DIR; delete server.holdingFn; delete server.txFn; delete server.recentFn;
  });
  await t('coin links are cleaned: handles become profile links, only https, wrong sites and script links are refused', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-')); process.env.DATA_DIR = dir; const server = require('../server.js'); await new Promise((r) => server.listen(0, r)); const port = server.address().port;
    const post = (b) => new Promise((r) => { const q = http.request({ port, path: '/api/metadata', method: 'POST' }, (res) => { let x = ''; res.on('data', (d) => (x += d)); res.on('end', () => r({ s: res.statusCode, b: JSON.parse(x) })); }); q.end(JSON.stringify(b)); });
    const get = (u) => new Promise((r) => http.get({ port, path: u }, (res) => { let x = ''; res.on('data', (d) => (x += d)); res.on('end', () => r(JSON.parse(x))); }));
    const ok = await post({ name: 'A', symbol: 'B', website: 'example.com/coin', twitter: '@mutantpad', telegram: 'https://t.me/mutant_pad' }); assert.strictEqual(ok.s, 201);
    const doc = await get('/metadata/' + ok.b.id + '.json'); assert.strictEqual(doc.website, 'https://example.com/coin'); assert.strictEqual(doc.twitter, 'https://x.com/mutantpad'); assert.strictEqual(doc.telegram, 'https://t.me/mutant_pad'); assert.strictEqual(doc.extensions.twitter, 'https://x.com/mutantpad');
    const post2 = await post({ name: 'A', symbol: 'B', twitter: 'https://twitter.com/someone/status/123?s=20#x' }); assert.strictEqual((await get('/metadata/' + post2.b.id + '.json')).twitter, 'https://twitter.com/someone/status/123?s=20', 'a post link is kept');
    for (const bad of [{ website: 'javascript:alert(1)' }, { website: 'https://user:pw@example.com' }, { twitter: 'https://evil.com/x' }, { telegram: 'https://x.com/a' }, { website: 'not a link' }, { website: 'a'.repeat(300) }]) assert.strictEqual((await post(Object.assign({ name: 'A', symbol: 'B' }, bad))).s, 400, JSON.stringify(bad));
    const none = await post({ name: 'A', symbol: 'B' }); assert.strictEqual((await get('/metadata/' + none.b.id + '.json')).website, undefined);
    server.close(); delete process.env.DATA_DIR;
  });
  await t('the founder coin is flagged in the config and the coin list, and listed first', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-')); process.env.DATA_DIR = dir; fs.mkdirSync(path.join(dir, 'progress'), { recursive: true });
    const A = 'ENU69GjmdEQRCNZQxh3HaTgMfeGBGgtuUyWoCbQztYWt', B = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU', job = (m, t) => ({ id: m.slice(0, 12), mint: m, pool: 'P'.repeat(44), name: m.slice(0, 3), symbol: 'X', pathId: 'devnet-fast', createdAt: t });
    fs.writeFileSync(path.join(dir, 'jobs.json'), JSON.stringify({ a: job(A, 1), b: job(B, 5) })); process.env.FOUNDER_MINT = A;
    const server = require('../server.js'); await new Promise((r) => server.listen(0, r)); const port = server.address().port, get = (u) => new Promise((r) => http.get({ port, path: u }, (res) => { let x = ''; res.on('data', (d) => (x += d)); res.on('end', () => r(JSON.parse(x))); }));
    assert.strictEqual((await get('/api/config')).founder, A); const list = (await get('/api/coins')).coins; assert.strictEqual(list[0].mint, A, 'older, but first'); assert.strictEqual(list[0].founder, true); assert.strictEqual(list[1].founder, false);
    delete process.env.FOUNDER_MINT; assert.strictEqual((await get('/api/config')).founder, null); server.close(); delete process.env.DATA_DIR;
  });
  await t('the founder species cannot be reached from any mint address, and is stable', () => {
    const Gn = require('../public/genome.js'); let any = false;
    for (let i = 0; i < 2000; i++) { const g = Gn.genomeFromMint('mint' + i + 'x'.repeat(i % 7)); if (g.species > 4 || g.founder) any = true; }
    assert.strictEqual(any, false, 'a normal coin never gets Patient Zero');
    const a = Gn.genomeFromMint('SameMint', { founder: true }), b = Gn.genomeFromMint('SameMint', { founder: true }); assert.deepStrictEqual(a.traits, b.traits); assert.strictEqual(a.species, 5); assert(a.traits.some((x) => x[1] === 'Patient Zero'));
    for (let n = 0; n < 5; n++) { const svg = Gn.creatureSvg(a, n); assert(svg.startsWith('<svg') && svg.endsWith('</svg>')); assert(svg.includes('<animate'), 'it shimmers'); }
    assert.notStrictEqual(Gn.creatureSvg(a, 4), Gn.creatureSvg(Gn.genomeFromMint('SameMint'), 4));
  });
  await t('the launch API: off without a key, key required, limits, metadata, both modes', async () => {
    process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-')); delete process.env.LAUNCH_API_KEY; process.env.LAUNCH_MAX_PER_DAY = '2';
    const server = require('../server.js'); const seen = []; server.launchFn = async (o) => { seen.push(o); return o.creator ? { mode: 'unsigned', mint: 'M'.repeat(44), pool: 'P'.repeat(44), transactions: ['AAAA'] } : { mode: 'signed', mint: 'M'.repeat(44), pool: 'P'.repeat(44), signatures: ['s'], registered: true }; };
    await new Promise((r) => server.listen(0, r)); const port = server.address().port;
    const call = (b, key) => new Promise((r) => { const q = http.request({ port, path: '/api/launch', method: 'POST', headers: key ? { 'x-api-key': key } : {} }, (res) => { let x = ''; res.on('data', (d) => (x += d)); res.on('end', () => r({ s: res.statusCode, b: JSON.parse(x) })); }); q.end(JSON.stringify(b)); });
    assert.strictEqual((await call({ name: 'A', symbol: 'A' }, 'k')).s, 503, 'switched off until a key is set');
    process.env.LAUNCH_API_KEY = 'secret-key';
    assert.strictEqual((await call({ name: 'A', symbol: 'A' })).s, 401); assert.strictEqual((await call({ name: 'A', symbol: 'A' }, 'wrong')).s, 401);
    assert.strictEqual((await call({ name: '', symbol: 'A' }, 'secret-key')).s, 400, 'name and symbol are required');
    assert.strictEqual((await call({ name: 'A', symbol: 'A', buySol: 5 }, 'secret-key')).s, 400, 'first buy is capped'); assert.strictEqual((await call({ name: 'A', symbol: 'A', raiseSol: 99 }, 'secret-key')).s, 400);
    assert.strictEqual((await call({ name: 'A', symbol: 'A', creator: 'not a wallet' }, 'secret-key')).s, 400); assert.strictEqual((await call({ name: 'A', symbol: 'A', pathId: 'nope' }, 'secret-key')).s, 400);
    assert.strictEqual((await call({ name: 'A', symbol: 'A', twitter: 'https://evil.com/x' }, 'secret-key')).s, 400, 'links are cleaned like the launch page');
    assert.strictEqual(seen.length, 0, 'nothing reached the chain code for rejected requests');
    const u = await call({ name: 'Bot Coin', symbol: 'BOT', description: 'd', creator: '22A8eNz1111111111111111111111111111111PTR1'.slice(0, 44), buySol: 0.1, twitter: '@botcoin' }, 'secret-key');
    assert.strictEqual(u.s, 201); assert.strictEqual(u.b.mode, 'unsigned'); assert(/\/metadata\/[a-f0-9]{16}\.json$/.test(u.b.uri)); assert.strictEqual(seen[0].buySol, 0.1); assert.strictEqual(seen[0].raiseSol, 3); assert.strictEqual(seen[0].pathId, 'devnet-fast');
    const sg = await call({ name: 'Bot Two', symbol: 'BT2' }, 'secret-key'); assert.strictEqual(sg.s, 201); assert.strictEqual(sg.b.mode, 'signed'); assert.strictEqual(seen[1].creator, undefined);
    assert.strictEqual((await call({ name: 'Bot Three', symbol: 'BT3' }, 'secret-key')).s, 429, 'daily limit');
    const doc = JSON.parse(fs.readFileSync(path.join(process.env.DATA_DIR, 'meta', u.b.metaId + '.json'), 'utf8')); assert.strictEqual(doc.twitter, 'https://x.com/botcoin');
    server.close(); delete server.launchFn; delete process.env.LAUNCH_API_KEY; delete process.env.LAUNCH_MAX_PER_DAY; delete process.env.DATA_DIR;
  });
  await t('FOUNDER_WALLET: the first coin by that wallet becomes the founder, once, and FOUNDER_MINT wins', async () => {
    const F = require('../lib/founder.js'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-')), env = { FOUNDER_WALLET: 'WalletA' };
    assert.strictEqual(F.current(dir, env), null, 'nobody yet');
    assert.strictEqual(F.claim(dir, 'SomeoneElse', 'M0', env), false, 'another wallet cannot take it'); assert.strictEqual(F.claim(dir, null, 'M0', env), false, 'an unreadable creator cannot take it');
    assert.strictEqual(F.claim(dir, 'WalletA', 'M1', env), true); assert.strictEqual(F.current(dir, env), 'M1');
    assert.strictEqual(F.claim(dir, 'WalletA', 'M2', env), false, 'only the first one counts'); assert.strictEqual(F.current(dir, env), 'M1');
    assert.strictEqual(F.current(dir, { FOUNDER_WALLET: 'WalletA', FOUNDER_MINT: 'Pinned' }), 'Pinned', 'FOUNDER_MINT overrides');
    assert.strictEqual(F.claim(dir, 'WalletA', 'M3', { FOUNDER_WALLET: 'WalletA', FOUNDER_MINT: 'Pinned' }), false);
    assert.strictEqual(F.current(dir, { FOUNDER_WALLET: 'WalletB' }), null, 'a different wallet variable does not inherit the old pick');
    assert.strictEqual(F.current(dir, {}), null, 'no variables, no founder');
  });
  await t('NETWORK: each network reads only its own variables, mainnet paths are SOL paths, config and launch API follow the network', async () => {
    const NWm = require('../lib/network.js'), keep = Object.assign({}, process.env);
    try {
      delete process.env.NETWORK; process.env.RPC_URL = 'https://mainnet.example/key'; process.env.RPC_PUBLIC = 'https://pub.example/key'; process.env.DEVNET_RPC_URL = 'https://dev.example'; process.env.DEVNET_RPC_PUBLIC = 'https://devpub.example';
      assert.strictEqual(NWm.network(), 'devnet'); assert.strictEqual(NWm.rpcServer(), 'https://dev.example', 'a devnet server never uses the mainnet RPC_URL'); assert.strictEqual(NWm.rpcPublic(), 'https://devpub.example');
      assert.deepStrictEqual(NWm.livePaths().map((p) => p.id).sort(), ['devnet-fast', 'devnet-test']); assert.strictEqual(NWm.defaultPath(), 'devnet-fast');
      process.env.NETWORK = 'mainnet';
      assert.strictEqual(NWm.rpcServer(), 'https://mainnet.example/key'); assert.strictEqual(NWm.rpcPublic(), 'https://pub.example/key');
      assert.deepStrictEqual(NWm.livePaths().map((p) => p.id), ['mainnet-standard'], 'the USD concept paths are not live'); assert.strictEqual(NWm.defaultPath(), 'mainnet-standard');
      const mp = NWm.livePaths()[0]; assert.strictEqual(mp.unit, 'SOL'); assert(mp.stages.every((s, i) => i === 0 || s.threshold > mp.stages[i - 1].threshold)); assert(mp.holdSeconds >= 600, 'a real hold time');
      delete process.env.RPC_URL; assert.throws(() => NWm.rpcServer(), /RPC_URL/, 'mainnet refuses to start without its own RPC');
      process.env.RPC_URL = 'https://mainnet.example/key'; process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-')); process.env.LAUNCH_API_KEY = 'k'; process.env.PLATFORM_ADMIN = 'AdminWallet1111111111111111111111111111111111';
      const server = require('../server.js'); const seen = []; server.launchFn = async (o) => { seen.push(o); return { mode: 'unsigned', mint: 'M'.repeat(44), pool: 'P'.repeat(44), transactions: [] }; };
      await new Promise((r) => server.listen(0, r)); const port = server.address().port;
      const call = (m, p, b, key) => new Promise((r) => { const q = http.request({ port, path: p, method: m, headers: key ? { 'x-api-key': key } : {} }, (res) => { let x = ''; res.on('data', (d) => (x += d)); res.on('end', () => r({ s: res.statusCode, b: JSON.parse(x) })); }); q.end(b ? JSON.stringify(b) : undefined); });
      const cfg = (await call('GET', '/api/config')).b; assert.strictEqual(cfg.network, 'mainnet'); assert.strictEqual(cfg.rpc, 'https://pub.example/key'); assert.strictEqual(cfg.raiseSol, 85); assert.strictEqual(cfg.fixedRaise, true); assert.strictEqual(cfg.platformAdmin, process.env.PLATFORM_ADMIN); assert.deepStrictEqual(cfg.paths.map((p) => p.id), ['mainnet-standard']);
      assert(!JSON.stringify(cfg).includes('mainnet.example/key'), 'the private RPC address is never sent to browsers');
      assert.strictEqual((await call('POST', '/api/launch', { name: 'A', symbol: 'A', raiseSol: 3 }, 'k')).s, 400, 'the raise is fixed on mainnet');
      assert.strictEqual((await call('POST', '/api/launch', { name: 'A', symbol: 'A', pathId: 'devnet-fast' }, 'k')).s, 400, 'a devnet path is refused on mainnet');
      const ok = await call('POST', '/api/launch', { name: 'A', symbol: 'A' }, 'k'); assert.strictEqual(ok.s, 201); assert.strictEqual(seen[0].raiseSol, 85); assert.strictEqual(seen[0].pathId, 'mainnet-standard');
      server.close(); delete server.launchFn;
    } finally { for (const k of Object.keys(process.env)) if (!(k in keep)) delete process.env[k]; Object.assign(process.env, keep); }
  });
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
