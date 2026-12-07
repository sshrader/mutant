'use strict';
// Run the crank.
//   node crank/run.js --path devnet-test --scenario honest        simulated clock, no network: shows what the rules do
//   node crank/run.js --path devnet-test --pool <addr> --rpc <url> [--interval 30] [--id name]    live (needs the SDK installed)
const path = require('path'), E = require('../sim/evolution.js');
const { createCrank, fileStore, memoryStore } = require('./crank.js'), { mockSource, SCENARIOS } = require('./sources.js');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d; };
const DATA = process.env.DATA_DIR || path.join(__dirname, '..', 'data');

(async () => {
  const pathId = arg('path', 'devnet-test'), pathDef = E.loadPaths().find((p) => p.id === pathId);
  if (!pathDef) throw new Error('unknown path ' + pathId);
  if (arg('pool')) {
    const { chainSource } = await import('./chain-source.mjs');
    const src = await chainSource({ rpcUrl: arg('rpc', process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com'), poolAddress: arg('pool') });
    const crank = createCrank({ id: arg('id', arg('pool').slice(0, 12)), pathDef, source: src, store: fileStore(path.join(DATA, 'progress')) });
    const every = +arg('interval', 30);
    let seen = crank.progress().stage;
    const go = async () => { const p = await crank.tickAsync(Math.floor(Date.now() / 1000)); if (p.stage !== seen) { seen = p.stage; console.log('EVOLVED ->', p.stageName); } console.log(new Date().toISOString(), 'cap', p.lastCap, 'stage', p.stageName, '|', p.lastError || p.lastReason); };
    go(); setInterval(go, every * 1000); return;
  }
  const scenario = arg('scenario', 'honest'), step = +arg('step', 30), end = +arg('seconds', 3000);
  const crank = createCrank({ id: 'sim', pathDef, source: mockSource(scenario), store: memoryStore() });
  console.log(`path ${pathId}, scenario ${scenario} (${Object.keys(SCENARIOS).join(' | ')}), every ${step}s for ${end}s`);
  let last = 0;
  for (let t = 0; t <= end; t += step) {
    const p = crank.tick(t);
    if (p.stage !== last) { console.log(`t=${t}s  EVOLVED -> ${p.stageName}  (cap ${p.lastCap.toFixed(2)})`); last = p.stage; }
  }
  const p = crank.progress(); console.log(`end: stage ${p.stage} (${p.stageName}), creator vested ${(p.vestedFraction * 100).toFixed(0)}%, last note: ${p.lastReason}`);
})().catch((e) => { console.error(e.message); process.exit(1); });
