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
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
