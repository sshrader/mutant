'use strict';
const assert = require('assert'), http = require('http');
const E = require('../sim/evolution.js');
let pass = 0, fail = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, '-', e.message); } };
const H = 3600;
const genome = E.createGenome({ stages: [{ threshold: 0 }, { threshold: 25000 }, { threshold: 100000 }, { threshold: 500000 }, { threshold: 1000000 }], holdSeconds: H, minLiquidity: 5000, maxGapSeconds: 600, minFractionAbove: 0.9, creatorAllocation: 1000, tranches: [0.1, 0.15, 0.2, 0.25, 0.3] });
const steady = (cap, from, to, step, liquidity) => { const a = []; for (let x = from; x <= to; x += step || 300) a.push({ t: x, cap, liquidity: liquidity || 20000 }); return a; };

(async () => {
  await t('a market cap that holds above the threshold expresses the next stage', () => {
    const r = E.express(genome, E.newState(), steady(40000, 0, 2 * H), 2 * H); assert(r.expressed); assert.strictEqual(r.state.stage, 1);
  });
  await t('a brief pump does not trigger a stage (time-weighted)', () => {
    const s = steady(10000, 0, 2 * H).map((x) => (x.t >= 2 * H - 600 ? Object.assign({}, x, { cap: 900000 }) : x));
    const r = E.express(genome, E.newState(), s, 2 * H); assert(!r.expressed); assert.match(r.reason, /enough of the window/);
  });
  await t('a short dip is tolerated, a long one is not', () => {
    const dip = (secs) => steady(60000, 0, 2 * H).map((x) => (x.t > 2 * H - secs && x.t <= 2 * H ? Object.assign({}, x, { cap: 1000 }) : x));
    assert(E.express(genome, E.newState(), dip(300), 2 * H).expressed);
    assert(!E.express(genome, E.newState(), dip(1500), 2 * H).expressed);
  });
  await t('thin liquidity blocks a stage even at a high market cap', () => {
    const s = steady(60000, 0, 2 * H).map((x) => (x.t === H ? Object.assign({}, x, { liquidity: 800 }) : x));
    const r = E.express(genome, E.newState(), s, 2 * H); assert(!r.expressed); assert.match(r.reason, /liquidity/);
  });
  await t('sparse or missing samples cannot be used to skip the hold window', () => {
    const s = [{ t: 0, cap: 60000, liquidity: 20000 }, { t: 2 * H, cap: 60000, liquidity: 20000 }];
    const r = E.express(genome, E.newState(), s, 2 * H); assert(!r.expressed); assert.match(r.reason, /gap/);
  });
  await t('samples that start too late do not cover the window', () => {
    const r = E.express(genome, E.newState(), steady(60000, H + 1000, 2 * H), 2 * H); assert(!r.expressed);
  });
  await t('stages go one at a time, in order, even if the cap is far above a later threshold', () => {
    let st = E.newState(); const s = steady(2000000, 0, 10 * H);
    st = E.express(genome, st, s, 2 * H).state; assert.strictEqual(st.stage, 1);
    st = E.express(genome, st, s, 4 * H).state; assert.strictEqual(st.stage, 2);
  });
  await t('evolution is irreversible: a later crash does not undo a stage', () => {
    let st = E.express(genome, E.newState(), steady(40000, 0, 2 * H), 2 * H).state;
    const r = E.express(genome, st, steady(100, 0, 5 * H), 5 * H); assert.strictEqual(r.state.stage, 1);
  });
  await t('the final stage cannot be passed', () => {
    let st = { stage: 4, expressedAt: [0] }; const r = E.express(genome, st, steady(9e9, 0, 2 * H), 2 * H); assert(!r.expressed); assert.match(r.reason, /final/);
  });
  await t('creator vesting releases one tranche per stage and never early', () => {
    let st = E.newState(); assert.strictEqual(E.vested(genome, st), 100);
    st = E.express(genome, st, steady(40000, 0, 2 * H), 2 * H).state; assert.strictEqual(E.vested(genome, st), 250);
    assert.strictEqual(E.vested(genome, { stage: 4, expressedAt: [] }), 1000);
  });
  await t('a genome with unordered thresholds or bad tranches is rejected', () => {
    assert.throws(() => E.createGenome({ stages: [{ threshold: 5 }, { threshold: 5 }] }));
    assert.throws(() => E.createGenome({ stages: [{ threshold: 0 }, { threshold: 1 }], tranches: [0.5, 0.2] }));
  });
  await t('every evolution path is a valid genome and an honest climb reaches its final stage', () => {
    const paths = E.loadPaths(); assert(paths.length >= 4);
    paths.forEach((p) => {
      const g = E.genomeFromPath(p); let st = E.newState(), samples = [];
      const last = p.stages[p.stages.length - 1].threshold;
      for (let x = 0; x <= p.holdSeconds * (p.stages.length + 3); x += 30) { samples.push({ t: x, cap: last * 1.5, liquidity: p.minLiquidity * 3 }); const r = E.express(g, st, samples, x); if (r.expressed) st = r.state; }
      assert.strictEqual(st.stage, p.stages.length - 1, p.id);
      assert.strictEqual(E.vested(g, st), 1, p.id + ' vests everything at the end');
    });
  });
  await t('path files are complete: names, taglines, unlocks, increasing thresholds', () => {
    E.loadPaths().forEach((p) => { assert(p.id && p.name && p.summary && ['USD', 'SOL'].includes(p.unit), p.id); p.stages.forEach((s) => assert(s.name && s.tagline && s.unlock && s.unlock.title && s.unlock.desc, p.id + ' ' + s.name)); });
  });
  await t('the devnet path uses SOL units, small thresholds and short windows', () => {
    for (const d of E.loadPaths().filter((p) => p.network === 'devnet')) { assert.strictEqual(d.unit, 'SOL'); assert.strictEqual(d.network, 'devnet'); assert(d.holdSeconds <= 600); assert(d.stages[d.stages.length - 1].threshold <= 20); }
  });
  await t('a branch can be chosen once, only at a branch stage, with a valid option', () => {
    const f = E.loadPaths().find((p) => p.id === 'fork'), g = E.genomeFromPath(f);
    assert.throws(() => E.choose(g, { stage: 1, expressedAt: [] }, 'crystal'), /no branch/);
    const s = E.choose(g, { stage: 2, expressedAt: [] }, 'crystal'); assert.strictEqual(s.choices[2], 'crystal');
    assert.throws(() => E.choose(g, s, 'venom'), /already chosen/);
    assert.throws(() => E.choose(g, { stage: 2, expressedAt: [] }, 'nope'), /unknown option/);
  });
  await t('the static server answers health and refuses path traversal', async () => {
    const server = require('../server.js');
    const get = (p) => new Promise((ok) => { const s = server.listen(0, () => { http.get({ port: s.address().port, path: p }, (r) => { r.resume(); r.on('end', () => { s.close(); ok(r.statusCode); }); }); }); });
    assert.strictEqual(await get('/api/health'), 200); assert.strictEqual(await get('/'), 200); assert.strictEqual(await get('/..%2fserver.js'), 404); assert.strictEqual(await get('/paths/devnet-test.json'), 200);
  });
  console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
