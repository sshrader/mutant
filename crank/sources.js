'use strict';
// Price sources for the crank. Each is { read(now) -> { cap, liquidity } | null }. Times are seconds.
// Mock scenarios are shaped for the devnet-test path (SOL units: stages at 2 / 5 / 10, hold 300s, max gap 120s, minimum liquidity 0.5).
const lerp = (a, b, x) => a + (b - a) * Math.min(1, Math.max(0, x));
const SCENARIOS = {
  // A steady climb past every threshold, with healthy liquidity.
  honest: (t) => ({ cap: lerp(0.5, 12, t / 2400), liquidity: 3 }),
  // Flat and low, then one huge short spike. Should NOT evolve anything.
  pump: (t) => ({ cap: t >= 600 && t < 660 ? 40 : 1, liquidity: 3 }),
  // Market cap is high but the pool is nearly empty. Should NOT evolve.
  thin: (t) => ({ cap: 12, liquidity: 0.2 }),
  // A good climb, but the price feed is dark for a stretch. The window cannot be covered until it is back for a full hold.
  gap: (t) => (t >= 200 && t < 700 ? null : { cap: lerp(0.5, 12, t / 2400), liquidity: 3 }),
  // Reaches stage 1 then crashes. The stage must stay.
  crash: (t) => ({ cap: t < 900 ? 3 : 0.2, liquidity: 3 })
};
function mockSource(name) {
  const f = SCENARIOS[name]; if (!f) throw new Error('unknown scenario ' + name + ' (try ' + Object.keys(SCENARIOS).join(', ') + ')');
  return { read: (now) => f(now) };
}
// A source that replays a fixed list of readings, for tests: [{ t, cap, liquidity } | { t, null: true }].
function scriptedSource(list) { return { read: (now) => { const r = list.find((x) => x.t === now); return !r || r.null ? null : { cap: r.cap, liquidity: r.liquidity }; } }; }

module.exports = { mockSource, scriptedSource, SCENARIOS };
