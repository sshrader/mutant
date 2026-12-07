'use strict';
// Pure rules for the Phase 2 and Phase 3 unlocks, kept separate from the server so they are easy to test.

// Drop ledger. A wallet is eligible only if it held the coin at BOTH the Phase 1 and the Phase 2 mutation, so buying just before
// a snapshot earns nothing. Its weight is the smaller of the two balances. Balances are raw token amounts (strings).
function dropLedger(snap1, snap2, limit) {
  if (!snap1 || !snap2) return { ready: false, entries: [], eligible: 0, totalWeight: '0' };
  const a = new Map((snap1.holders || []).map((h) => [h.owner, BigInt(h.amount)])), rows = [];
  for (const h of snap2.holders || []) { const x = a.get(h.owner); if (x === undefined) continue; const y = BigInt(h.amount); rows.push({ owner: h.owner, weight: x < y ? x : y }); }
  rows.sort((p, q) => (q.weight > p.weight ? 1 : q.weight < p.weight ? -1 : 0));
  const total = rows.reduce((s, r) => s + r.weight, 0n);
  return { ready: true, eligible: rows.length, totalWeight: total.toString(), entries: rows.slice(0, limit || 20).map((r) => ({ owner: r.owner, weight: r.weight.toString(), share: total ? Number((r.weight * 1000000n) / total) / 10000 : 0 })) };
}

// Vote. Only wallets in the Phase 3 snapshot can vote, weighted by their balance then. One vote per wallet, changeable until the window closes.
function tally(options, votes, snap) {
  const bal = new Map(((snap && snap.holders) || []).map((h) => [h.owner, BigInt(h.amount)])), out = {};
  for (const o of options) out[o.id] = { id: o.id, label: o.label, count: 0, weight: 0n };
  let total = 0n;
  for (const [owner, v] of Object.entries(votes || {})) { const w = bal.get(owner); if (w === undefined || !out[v.option]) continue; out[v.option].count++; out[v.option].weight += w; total += w; }
  return { options: options.map((o) => ({ id: o.id, label: o.label, count: out[o.id].count, weight: out[o.id].weight.toString(), pct: total ? Number((out[o.id].weight * 10000n) / total) / 100 : 0 })), totalWeight: total.toString() };
}
const voteWindow = (pathDef, phase3EventT) => { const secs = (pathDef && pathDef.voteSeconds) || 86400; return { opensAt: phase3EventT, closesAt: phase3EventT + secs }; };
module.exports = { dropLedger, tally, voteWindow };
