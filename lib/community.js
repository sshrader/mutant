'use strict';
// Phase 2 and 3 features: sign-in by wallet signature, the holder room, the drop ledger and the Phase 3 vote.
// Files live under DATA_DIR: rooms/<id>.json, votes/<id>.json, secret.txt. The server reads the chain only through ctx.holdingOf.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const A = require('./auth.js'), R = require('./rules.js');

const MINT = '([1-9A-HJ-NP-Za-km-z]{32,44})';
const ROOM_MIN_STAGE = 2, VOTE_STAGE = 3, MAX_MSG = 280, MAX_ROOM = 200, POST_GAP_MS = 5000, TOKEN_MS = 2 * 3600 * 1000;
const challenges = new Map(), lastPost = new Map();

function readJson(req, limit, cb) {
  let body = '', over = false; req.on('data', (d) => { body += d; if (body.length > limit) { over = true; req.destroy(); } });
  req.on('end', () => { if (over) return cb(new Error('too large')); try { cb(null, body ? JSON.parse(body) : {}); } catch (e) { cb(new Error('bad json')); } });
}
const readFile = (f, dflt) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return dflt; } };
const writeFile = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v)); };
const short = (o) => o.slice(0, 4) + '…' + o.slice(-4);

function secretFor(dir) {
  if (process.env.ROOM_SECRET) return process.env.ROOM_SECRET;
  const f = path.join(dir, 'secret.txt'); try { return fs.readFileSync(f, 'utf8'); } catch (e) {}
  const s = crypto.randomBytes(32).toString('hex'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, s, { mode: 0o600 }); return s;
}

// ctx: { json, DATA(), jobByMint, pathOf, readProgress, readWitness, holdingOf(mint, owner) -> Promise<string raw amount> }
function handle(req, res, p, ctx) {
  const dir = ctx.DATA(); let m;
  const stageOf = (job) => { const pr = ctx.readProgress(job.id); return pr && pr.state ? pr.state.stage : 0; };
  const eventT = (job, stage) => { const pr = ctx.readProgress(job.id), e = pr && (pr.events || []).find((x) => x.stage === stage); return e ? e.t : null; };
  const authed = (job) => A.readToken((String(req.headers.authorization || '').match(/^Bearer (.+)$/) || [])[1], secretFor(dir)) ;
  const needJob = (mint) => { const j = ctx.jobByMint(mint); if (!j) ctx.json(res, 404, { error: 'This server is not watching that coin.' }); return j; };

  // ---- sign-in ----
  if (req.method === 'POST' && p === '/api/auth/challenge') return readJson(req, 1000, (e, a) => {
    if (e) return ctx.json(res, 400, { error: e.message });
    const mint = String(a.mint || ''), owner = String(a.owner || ''); if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint) || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(owner)) return ctx.json(res, 400, { error: 'bad mint or wallet' });
    if (!ctx.jobByMint(mint)) return ctx.json(res, 404, { error: 'This server is not watching that coin.' });
    for (const [k, v] of challenges) if (v.exp < Date.now()) challenges.delete(k);
    if (challenges.size > 5000) return ctx.json(res, 429, { error: 'Busy, try again shortly.' });
    const nonce = crypto.randomBytes(12).toString('hex'); challenges.set(nonce, { mint, owner, exp: Date.now() + 5 * 60 * 1000 });
    ctx.json(res, 200, { nonce, message: A.challengeText(mint, owner, nonce) });
  });
  if (req.method === 'POST' && p === '/api/auth/login') return readJson(req, 2000, async (e, a) => {
    if (e) return ctx.json(res, 400, { error: e.message });
    const ch = challenges.get(String(a.nonce || ''));
    if (!ch || ch.exp < Date.now() || ch.mint !== a.mint || ch.owner !== a.owner) return ctx.json(res, 400, { error: 'That sign-in request expired. Try again.' });
    challenges.delete(String(a.nonce)); // single use
    let sig; try { sig = Buffer.from(String(a.signature || ''), 'base64'); } catch (x) { sig = null; }
    if (!A.verifySignature(ch.owner, A.challengeText(ch.mint, ch.owner, a.nonce), sig)) return ctx.json(res, 401, { error: 'The signature did not match this wallet.' });
    try {
      const held = BigInt(await ctx.holdingOf(ch.mint, ch.owner));
      if (held === 0n) return ctx.json(res, 403, { error: 'This wallet holds none of this coin.' });
      ctx.json(res, 200, { token: A.makeToken({ owner: ch.owner, mint: ch.mint, exp: Date.now() + TOKEN_MS }, secretFor(dir)), owner: ch.owner, held: held.toString() });
    } catch (x) { ctx.json(res, 502, { error: 'Could not check your balance: ' + (x.message || x) }); }
  });

  // ---- holder room (Phase 2) ----
  if ((m = p.match(new RegExp('^/api/room/' + MINT + '$')))) {
    const job = needJob(m[1]); if (!job) return true;
    const tk = authed(job); if (!tk || tk.mint !== job.mint) return ctx.json(res, 401, { error: 'Sign in with your wallet first.' });
    if (stageOf(job) < ROOM_MIN_STAGE) return ctx.json(res, 403, { error: 'The room opens at Phase 2.' });
    const f = path.join(dir, 'rooms', job.id + '.json');
    if (req.method === 'GET') return ctx.json(res, 200, { messages: readFile(f, []).slice(-60), you: short(tk.owner) });
    if (req.method === 'POST') return readJson(req, 2000, async (e, a) => {
      if (e) return ctx.json(res, 400, { error: e.message });
      const text = String(a.text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, MAX_MSG); if (!text) return ctx.json(res, 400, { error: 'Write something first.' });
      const now = Date.now(), k = tk.owner + job.id; if (now - (lastPost.get(k) || 0) < POST_GAP_MS) return ctx.json(res, 429, { error: 'Slow down a little.' });
      try { if (BigInt(await ctx.holdingOf(job.mint, tk.owner)) === 0n) return ctx.json(res, 403, { error: 'This wallet no longer holds the coin.' }); } catch (x) { return ctx.json(res, 502, { error: 'Could not check your balance.' }); }
      lastPost.set(k, now); const all = readFile(f, []); all.push({ t: Math.floor(now / 1000), from: short(tk.owner), text }); writeFile(f, all.slice(-MAX_ROOM));
      ctx.json(res, 200, { ok: true });
    });
  }

  // ---- drop ledger and creator-funded drops (Phase 2) ----
  // The ledger says who shares and how much. A funder can turn it into real SOL payments from their own wallet: the server makes a plan,
  // the funder's wallet signs and sends it in batches, and each batch is checked against the chain before it is recorded as paid.
  const dropsFile = (job) => path.join(dir, 'drops', job.id + '.json'), summary = (d, you) => ({ id: d.id, t: d.t, funder: short(d.funder), mine: !!you && d.funder === you, sol: d.lamports / 1e9, recipients: d.recipients, skipped: d.skipped, batches: d.batches.length, paid: d.batches.filter((b) => b.sig).length, sigs: d.batches.filter((b) => b.sig).map((b) => b.sig) });
  if (req.method === 'GET' && (m = p.match(new RegExp('^/api/drop/' + MINT + '$')))) {
    const job = needJob(m[1]); if (!job) return true;
    const w = ctx.readWitness(job.id), led = R.dropLedger(w[1], w[2], 20), tk = authed(job), mineTk = tk && tk.mint === job.mint ? tk.owner : null, drops = readFile(dropsFile(job), []); let you = null;
    if (led.ready && mineTk) { const all = R.dropLedger(w[1], w[2], 100000), row = all.entries.find((r) => r.owner === mineTk); you = row ? { share: row.share, weight: row.weight } : { share: 0, weight: '0' }; }
    const paidAny = drops.some((d) => d.batches.some((b) => b.sig));
    return ctx.json(res, 200, { ready: led.ready, eligible: led.eligible, totalWeight: led.totalWeight, entries: led.entries.map((r) => ({ owner: short(r.owner), share: r.share })), you, drops: drops.slice(-8).reverse().map((d) => summary(d, mineTk)),
      pool: { funded: paidAny, note: paidAny ? 'Drops are paid by whoever funds them, straight from their wallet and checked on chain. Nothing is held in escrow.' : 'No drop has been paid yet. This shows who would share a drop and how much; a funder can pay one from their own wallet.' } });
  }
  if ((m = p.match(new RegExp('^/api/drop/' + MINT + '/(plan|record)$'))) && req.method === 'POST') {
    const job = needJob(m[1]); if (!job) return true; const kind = m[2];
    const tk = authed(job); if (!tk || tk.mint !== job.mint) return ctx.json(res, 401, { error: 'Sign in with your wallet first.' });
    if (stageOf(job) < ROOM_MIN_STAGE) return ctx.json(res, 403, { error: 'Drops open at Phase 2.' });
    const f = dropsFile(job);
    return readJson(req, 2000, async (e, a) => {
      if (e) return ctx.json(res, 400, { error: e.message });
      const drops = readFile(f, []);
      if (kind === 'plan') {
        const w = ctx.readWitness(job.id), led = R.dropLedger(w[1], w[2], 100000); if (!led.ready) return ctx.json(res, 403, { error: 'The Phase 1 and Phase 2 witness lists are not ready.' });
        const lamports = Number(a.lamports); if (!Number.isInteger(lamports) || lamports < 10000000 || lamports > 100e9) return ctx.json(res, 400, { error: 'Pick an amount between 0.01 and 100 SOL.' });
        if (drops.filter((d) => d.funder === tk.owner && d.batches.some((b) => !b.sig) && Date.now() / 1000 - d.t < 3600).length >= 3) return ctx.json(res, 429, { error: 'Finish or wait out your unfinished drops first.' });
        const plan = R.planDrop(led.entries, lamports); if (!plan.recipients) return ctx.json(res, 400, { error: 'That is too small to split between the eligible wallets.' });
        const d = { id: crypto.randomBytes(6).toString('hex'), t: Math.floor(Date.now() / 1000), funder: tk.owner, lamports: plan.paid, recipients: plan.recipients, skipped: plan.skipped, batches: plan.batches.map((b) => ({ transfers: b, sig: null })) };
        drops.push(d); writeFile(f, drops.slice(-50));
        return ctx.json(res, 200, { id: d.id, funder: d.funder, sol: d.lamports / 1e9, recipients: d.recipients, skipped: d.skipped, batches: d.batches.map((b, i) => ({ index: i, transfers: b.transfers, sig: b.sig })) });
      }
      const d = drops.find((x) => x.id === String(a.id || '')); if (!d) return ctx.json(res, 404, { error: 'Unknown drop.' });
      if (d.funder !== tk.owner) return ctx.json(res, 403, { error: 'Only the wallet that planned this drop can record it.' });
      if (a.resume) {
        // Before anything is sent again, look for a payment that already landed but was not recorded, so a batch is never paid twice.
        if (d.batches.some((x) => !x.sig)) {
          let found; try { found = await ctx.recentTxs(d.funder, d.t); } catch (x) { return ctx.json(res, 502, { error: 'Could not check the chain for earlier payments, so nothing was sent. Try again in a moment.' }); }
          const used = new Set(drops.flatMap((x) => x.batches.map((y) => y.sig)).filter(Boolean));
          for (const b of d.batches) { if (b.sig) continue; const hit = found.find((f) => !used.has(f.sig) && R.verifyDropTx(f.tx, d.funder, b.transfers).ok); if (hit) { b.sig = hit.sig; used.add(hit.sig); } }
          writeFile(f, drops);
        }
        return ctx.json(res, 200, { id: d.id, funder: d.funder, batches: d.batches.map((b, i) => ({ index: i, transfers: b.transfers, sig: b.sig })) });
      }
      const bi = Number(a.batch), sig = String(a.signature || ''), b = d.batches[bi];
      if (!b || !/^[1-9A-HJ-NP-Za-km-z]{60,100}$/.test(sig)) return ctx.json(res, 400, { error: 'Bad batch or signature.' });
      if (b.sig) return ctx.json(res, 200, { ok: true, already: true });
      if (drops.some((x) => x.batches.some((y) => y.sig === sig))) return ctx.json(res, 400, { error: 'That transaction was already recorded.' });
      let tx; try { tx = await ctx.getTx(sig); } catch (x) { return ctx.json(res, 502, { error: 'Could not read the transaction: ' + (x.message || x) }); }
      if (!tx) return ctx.json(res, 404, { error: 'The network does not know that transaction yet. Try again in a moment.' });
      const v = R.verifyDropTx(tx, d.funder, b.transfers); if (!v.ok) return ctx.json(res, 400, { error: v.reason });
      b.sig = sig; writeFile(f, drops); ctx.json(res, 200, { ok: true, paid: d.batches.filter((y) => y.sig).length, of: d.batches.length });
    });
  }

  // ---- vote (Phase 3) ----
  if ((m = p.match(new RegExp('^/api/vote/' + MINT + '$')))) {
    const job = needJob(m[1]); if (!job) return true;
    const pd = ctx.pathOf(job), opts = (pd && pd.stages[VOTE_STAGE] && pd.stages[VOTE_STAGE].unlock.options) || [], t3 = eventT(job, VOTE_STAGE);
    const f = path.join(dir, 'votes', job.id + '.json'), snap = ctx.readWitness(job.id)[VOTE_STAGE];
    const win = t3 ? R.voteWindow(pd, t3) : null, open = !!win && Date.now() / 1000 < win.closesAt;
    if (req.method === 'GET') {
      const tk = authed(job), votes = readFile(f, {}), t = R.tally(opts, votes, snap), mine = tk && tk.mint === job.mint ? votes[tk.owner] : null;
      return ctx.json(res, 200, { available: !!t3, open, opensAt: win && win.opensAt, closesAt: win && win.closesAt, options: t.options, totalWeight: t.totalWeight, voters: Object.keys(votes).length, yours: mine ? mine.option : null, snapshotReady: !!snap });
    }
    if (req.method === 'POST') return readJson(req, 1000, (e, a) => {
      if (e) return ctx.json(res, 400, { error: e.message });
      const tk = authed(job); if (!tk || tk.mint !== job.mint) return ctx.json(res, 401, { error: 'Sign in with your wallet first.' });
      if (!t3) return ctx.json(res, 403, { error: 'The vote opens at Phase 3.' }); if (!open) return ctx.json(res, 403, { error: 'The vote is closed.' });
      if (!opts.some((o) => o.id === a.option)) return ctx.json(res, 400, { error: 'Unknown option.' });
      if (!snap || !(snap.holders || []).some((h) => h.owner === tk.owner)) return ctx.json(res, 403, { error: 'Only wallets that held the coin when it reached Phase 3 can vote.' });
      const votes = readFile(f, {}); votes[tk.owner] = { option: a.option, t: Math.floor(Date.now() / 1000) }; writeFile(f, votes); ctx.json(res, 200, { ok: true });
    });
  }
  return false;
}
module.exports = { handle };
