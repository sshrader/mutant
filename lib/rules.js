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

// Splits a SOL amount across the drop ledger by weight. A wallet whose share would be under `minEach` lamports is left out (a tiny
// transfer to an empty wallet can be refused by the network), and the rest are recalculated. Rounding leftovers stay with the funder.
// Transfers go out in batches because one transaction only has room for about 15 of them.
function planDrop(entries, lamports, opts) {
  const MIN = BigInt((opts && opts.minEach) || 1000000), PER = (opts && opts.perBatch) || 15, total = BigInt(lamports);
  let pool = (entries || []).map((e) => ({ owner: e.owner, w: BigInt(e.weight) })).filter((e) => e.w > 0n), skipped = 0, rows = [];
  while (pool.length) {
    const tw = pool.reduce((a, e) => a + e.w, 0n); rows = pool.map((e) => ({ owner: e.owner, w: e.w, amt: (total * e.w) / tw }));
    const low = rows.filter((e) => e.amt < MIN); if (!low.length) break;
    const smallest = low.reduce((a, b) => (a.w <= b.w ? a : b)); pool = pool.filter((e) => e.owner !== smallest.owner); skipped++; rows = [];
  }
  rows.sort((a, b) => (b.amt > a.amt ? 1 : b.amt < a.amt ? -1 : 0));
  const transfers = rows.map((r) => ({ to: r.owner, lamports: Number(r.amt) })), batches = [];
  for (let i = 0; i < transfers.length; i += PER) batches.push(transfers.slice(i, i + PER));
  return { transfers, batches, recipients: transfers.length, skipped, paid: transfers.reduce((a, t) => a + t.lamports, 0) };
}

// Wallets add their own instructions to what they sign. These two only set the fee priority or assert account state, and cannot move funds.
const HARMLESS = new Set(['ComputeBudget111111111111111111111111111111', 'L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95']);

// Checks a transaction read back from the chain (jsonParsed) against what was planned: it succeeded, the funder signed and paid the fee,
// it holds nothing but plain SOL transfers from the funder, and those transfers are exactly the planned ones.
function verifyDropTx(tx, funder, planned) {
  try {
    if (!tx || !tx.meta) return { ok: false, reason: 'Transaction not found.' };
    if (tx.meta.err) return { ok: false, reason: 'That transaction failed on chain.' };
    const keys = tx.transaction.message.accountKeys, first = keys[0] && (keys[0].pubkey || keys[0]);
    if (String(first) !== funder || (keys[0].signer === false)) return { ok: false, reason: 'It was not signed and paid for by the funder.' };
    const ixs = tx.transaction.message.instructions, want = new Map(); let seen = 0;
    for (const t of planned) want.set(t.to + ':' + t.lamports, (want.get(t.to + ':' + t.lamports) || 0) + 1);
    for (const ix of ixs) {
      const pi = ix.parsed;
      if (ix.program === 'system' && pi && pi.type === 'transfer') {
        if (pi.info.source !== funder) return { ok: false, reason: 'A transfer came from another wallet.' };
        const k = pi.info.destination + ':' + pi.info.lamports, n = want.get(k); if (!n) return { ok: false, reason: 'A transfer does not match the plan.' }; want.set(k, n - 1); seen++;
      } else if (!HARMLESS.has(ix.programId && String(ix.programId))) return { ok: false, reason: 'It holds an instruction from another program (' + String(ix.programId || ix.program) + ').' };
    }
    if (seen !== planned.length) return { ok: false, reason: 'It holds ' + seen + ' of the ' + planned.length + ' planned transfers.' };
    return { ok: true };
  } catch (e) { return { ok: false, reason: 'Could not read that transaction.' }; }
}
module.exports = { dropLedger, tally, voteWindow, planDrop, verifyDropTx };
