'use strict';
// Mutant evolution rules as a pure, chain-free model. This is NOT the on-chain program; it pins down the rules
// (so they can be tested now) that the program and the devnet tests must follow.
//
// Rules modeled:
//  - A genome is fixed at launch: stages (market-cap thresholds), hold window, minimum liquidity, max gap between samples,
//    and creator vesting tranches (one per stage).
//  - Stages evolve one at a time, in order, and never go back.
//  - A stage can be expressed only if the market cap stayed at or above its threshold for at least `minFractionAbove` (default 90%) of the hold window
//    (a plain average is not enough: a short huge pump would drag it up),
//    liquidity stayed at or above the minimum for the whole window, and the price samples cover the window without big gaps.
//  - Expressing a stage releases that stage's creator vesting tranche.

function createGenome(o) {
  const g = Object.assign({ stages: [], holdSeconds: 3600, minLiquidity: 5000, maxGapSeconds: 900, minFractionAbove: 0.9, creatorAllocation: 0, tranches: [] }, o);
  if (!g.stages.length) throw new Error('genome needs stages');
  for (let i = 1; i < g.stages.length; i++) if (g.stages[i].threshold <= g.stages[i - 1].threshold) throw new Error('thresholds must increase');
  if (g.tranches.length && g.tranches.length !== g.stages.length) throw new Error('one tranche per stage');
  if (g.tranches.length && Math.abs(g.tranches.reduce((a, b) => a + b, 0) - 1) > 1e-9) throw new Error('tranches must sum to 1');
  return Object.freeze(g);
}

function newState() { return { stage: 0, expressedAt: [0] }; } // stage 0 = base form, active from launch

// samples: [{ t, cap, liquidity }] sorted by t. Price is treated as constant from one sample until the next (like a cumulative-price oracle).
// Returns the time-weighted average, the lowest liquidity, and the share of the window spent at or above `threshold`.
function windowStats(samples, t0, t1, maxGap, threshold) {
  if (!samples.length || samples[0].t > t0) return { ok: false, reason: 'no samples cover the start of the window' };
  const pts = samples.filter((s) => s.t <= t1);
  if (!pts.length || pts[pts.length - 1].t < t1 - maxGap) return { ok: false, reason: 'samples too old' };
  let area = 0, above = 0, minLiq = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = Math.max(pts[i].t, t0), b = i + 1 < pts.length ? Math.min(pts[i + 1].t, t1) : t1;
    if (b <= a) continue;
    if (b - a > maxGap) return { ok: false, reason: 'gap between samples is too large' };
    area += pts[i].cap * (b - a); minLiq = Math.min(minLiq, pts[i].liquidity); if (pts[i].cap >= threshold) above += b - a;
  }
  return { ok: true, twap: area / (t1 - t0), minLiquidity: minLiq, fractionAbove: above / (t1 - t0) };
}

function canExpress(genome, state, samples, now) {
  const next = state.stage + 1; if (next >= genome.stages.length) return { ok: false, reason: 'already at the final stage' };
  const st = windowStats(samples, now - genome.holdSeconds, now, genome.maxGapSeconds, genome.stages[next].threshold); if (!st.ok) return st;
  if (st.minLiquidity < genome.minLiquidity) return { ok: false, reason: 'liquidity dipped below the minimum' };
  if (st.fractionAbove < genome.minFractionAbove) return { ok: false, reason: 'market cap was not above the threshold for enough of the window' };
  return { ok: true, stage: next, twap: st.twap };
}

// Anyone may call this. Returns a new state (never mutates), or the same state with the reason it did not change.
function express(genome, state, samples, now) {
  const c = canExpress(genome, state, samples, now);
  if (!c.ok) return { state, expressed: false, reason: c.reason };
  return { state: { stage: c.stage, expressedAt: state.expressedAt.concat(now) }, expressed: true };
}

// Share of the creator allocation that has been released so far (stage 0 releases tranche 0 at launch).
function vested(genome, state) {
  if (!genome.tranches.length) return 0;
  let f = 0; for (let i = 0; i <= state.stage; i++) f += genome.tranches[i];
  return genome.creatorAllocation * f;
}

module.exports = { createGenome, newState, canExpress, express, vested, windowStats };

// ---- evolution paths (public/paths/*.json) ----
const fs = require('fs'), path = require('path');
const PATH_DIR = path.join(__dirname, '..', 'public', 'paths');
function loadPaths() {
  const ids = JSON.parse(fs.readFileSync(path.join(PATH_DIR, 'index.json'), 'utf8')).paths;
  return ids.map((id) => JSON.parse(fs.readFileSync(path.join(PATH_DIR, id + '.json'), 'utf8')));
}
// Turn a path file into a genome (creator allocation is expressed as a fraction: 1 = all of it).
function genomeFromPath(p) {
  return createGenome({ stages: p.stages, holdSeconds: p.holdSeconds, minLiquidity: p.minLiquidity, maxGapSeconds: p.maxGapSeconds, minFractionAbove: p.minFractionAbove, creatorAllocation: 1, tranches: p.creatorTranches });
}
// At a branch stage the token takes one option, once. Returns a new state or throws.
function choose(genome, state, option) {
  const st = genome.stages[state.stage];
  if (!st.branch) throw new Error('this stage has no branch');
  if ((state.choices || {})[state.stage]) throw new Error('branch already chosen');
  if (!st.branch.options.some((o) => o.id === option)) throw new Error('unknown option');
  return Object.assign({}, state, { choices: Object.assign({}, state.choices, { [state.stage]: option }) });
}
Object.assign(module.exports, { loadPaths, genomeFromPath, choose });
