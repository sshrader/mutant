'use strict';
// Usage: node sim/run.js [path-id]   Prints a simulated honest climb through a path (market cap rising steadily).
const E = require('./evolution.js');
const id = process.argv[2] || 'devnet-test', p = E.loadPaths().find((x) => x.id === id);
if (!p) { console.error('unknown path. try: ' + E.loadPaths().map((x) => x.id).join(', ')); process.exit(1); }
const g = E.genomeFromPath(p), last = p.stages[p.stages.length - 1].threshold, step = 60, samples = []; let st = E.newState(), t = 0;
console.log(p.name + ' (' + p.unit + ', ' + p.network + '): hold ' + p.holdSeconds + 's, min liquidity ' + p.minLiquidity + ', ' + p.stages.length + ' stages');
for (; t <= p.holdSeconds * (p.stages.length + 2) + 3600; t += step) {
  const cap = Math.min(last * 1.3, (t / (p.holdSeconds * (p.stages.length + 1))) * last * 1.3);
  samples.push({ t, cap, liquidity: p.minLiquidity * 4 });
  const r = E.express(g, st, samples, t); if (r.expressed) { st = r.state; console.log('t=' + t + 's  cap~' + cap.toFixed(2) + '  -> stage ' + (st.stage + 1) + ': ' + p.stages[st.stage].name + ' (' + p.stages[st.stage].unlock.title + ')  creator vested ' + Math.round(E.vested(g, st) * 100) + '%'); }
}
console.log(st.stage === p.stages.length - 1 ? 'reached the final stage' : 'stopped at stage ' + (st.stage + 1));
