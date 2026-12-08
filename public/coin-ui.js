// Coin page: one coin's creature, genome, stage progress, mutation history, and a wallet to buy or sell. Reads /api/coin/<mint>.
(function () {
  var mint = location.pathname.split('/').pop(), G = window.MutantGenome, L = window.MutantLaunch, data = null, wallet = null, addr = null, platform = null, busy = false;
  var root = document.getElementById('coinpage');
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function ago(ms) { var s = Math.max(0, Math.round((Date.now() - ms) / 1000)); return s < 90 ? s + ' s ago' : s < 5400 ? Math.round(s / 60) + ' min ago' : Math.round(s / 3600) + ' h ago'; }
  function provider() { return window.phantom && window.phantom.solana || window.solana; }
  function say(t) { var l = document.getElementById('clog'); if (l) l.textContent = new Date().toLocaleTimeString() + '  ' + t + '\n' + l.textContent; }
  function step(label) { say(label); return function (state, detail) { say('  ' + (state === 'err' ? 'ERROR ' : '') + label + (detail ? ': ' + detail : '')); }; }

  // The coin's own description and links, as its creator entered them. Only https links are shown.
  function metaBlock() {
    var m = data && data.meta; if (!m) return '';
    var safe = function (u) { return /^https:\/\/[^\s"<>]+$/.test(u || '') ? u : ''; }, links = [['Website', safe(m.website)], ['X', safe(m.twitter)], ['Telegram', safe(m.telegram)]].filter(function (l) { return l[1]; });
    return (m.description ? '<p style="margin:12px 0 0;max-width:520px;overflow-wrap:anywhere">' + esc(m.description) + '</p>' : '') +
      (links.length ? '<div class="lrow" style="margin-top:10px">' + links.map(function (l) { return '<a class="cardlink" target="_blank" rel="noopener noreferrer nofollow" href="' + esc(l[1]) + '">' + l[0] + '</a>'; }).join('') + '</div>' : '');
  }
  function draw() {
    if (!data) return;
    var p = data.path, st = data.progress.state.stage, n = p.stages.length, gn = G.genomeFromMint(mint, { founder: !!data.founder }), last = data.progress.samples[data.progress.samples.length - 1];
    var cur = p.stages[st], next = p.stages[st + 1], forms = function (i) { return G.formFor(i, n); };
    var pct = next && last ? Math.max(0, Math.min(100, Math.round((last.cap - cur.threshold) / (next.threshold - cur.threshold) * 100))) : (next ? 0 : 100);
    var ev = {}; data.progress.events.forEach(function (e) { ev[e.stage] = e.t; });
    var h = '<header class="hero" style="padding:40px 0 10px"><div class="r" style="align-items:center"><div><div class="mono">' + esc(p.name) + ' path · ' + (window.MUTANT_NET === 'mainnet' ? 'mainnet' : 'devnet') + (data.founder ? ' · <span class="okc">founder coin</span>' : '') + '</div><h1 style="margin:6px 0">' + esc(data.job.name) + ' <span class="grad">$' + esc(data.job.symbol) + '</span></h1>' +
      '<div class="mono2 lmut">' + esc(mint) + '</div>' +
      '<div class="lrow" style="margin-top:12px"><span id="openin-top"></span></div>' +
      '<div class="lrow" style="margin-top:14px">' + gn.traits.map(function (t) { return '<span class="pill" style="background:#15122b;color:var(--txt);border:1px solid var(--line2)">' + esc(t[0]) + ': ' + esc(t[1]) + '</span>'; }).join('') + '</div>' +
      metaBlock() +
      '<p class="lmut" style="margin-top:12px">' + (data.founder ? 'The founder coin has its own species, Patient Zero, which no other coin can have. It never changes; only the form does.' : 'Genome computed from the mint address. It never changes; only the form does.') + '</p></div>' +
      '<figure class="big" id="hero" style="margin:0">' + G.creatureSvg(gn, forms(st)) + '</figure></div></header>';
    h += '<section style="padding-top:10px"><div class="two"><div class="box hud lbox"><h3>Now</h3><div style="font:700 22px var(--head)">' + esc(cur.name) + '</div>' +
      '<div class="lmut">' + (last ? 'Market cap <b style="color:var(--txt)">' + last.cap.toFixed(3) + ' SOL</b> · liquidity ' + last.liquidity.toFixed(2) + ' SOL' : 'Waiting for the first reading…') + '</div>' +
      (next ? '<div class="bar" style="margin:12px 0 4px"><i style="width:' + pct + '%"></i></div><div class="lmut">Next: <b style="color:var(--txt)">' + esc(next.name) + '</b> at ' + next.threshold + ' SOL, held for ' + p.holdSeconds + ' s (' + Math.round(p.minFractionAbove * 100) + '% of the window)</div>' : '<div class="lmut" style="margin-top:10px">Final form reached.</div>') +
      '<div class="' + (data.progress.lastError ? 'bad' : 'lmut') + '" style="margin-top:8px;font-size:13px">' + esc(data.progress.lastError || data.progress.lastReason || '') + '</div></div>' +
      '<div class="box hud lbox"><h3>Trade</h3><div id="cw" class="lmut"></div></div></div></section>';
    h += '<section><h2>Mutations</h2><p class="sub">Each form unlocks when its market cap threshold holds. A stage reached stays, even if the price falls.</p><div class="stagegrid">' +
      p.stages.map(function (s, i) {
        var done = i <= st, w = data.witnesses && data.witnesses[i], ships = s.unlock.ships;
        return '<div class="stagecard hud' + (done ? '' : ' dormant') + '"><div style="height:120px">' + G.creatureSvg(gn, forms(i)) + '</div><b>' + esc(s.name) + '</b><div class="lmut">' + (i ? s.threshold + ' SOL cap' : 'At launch') + '</div>' +
          '<div style="margin-top:6px;font-weight:600">' + esc(s.unlock.title) + '</div><div class="lmut" style="font-size:12.5px;margin-top:2px">' + esc(s.unlock.desc) + '</div>' +
          '<div style="margin-top:6px"><span class="tag ' + (ships === true ? 'live' : 'soon') + '">' + (ships === true ? 'Live' : ships === 'partial' ? 'Partly live' : 'Planned') + '</span></div>' +
          '<div class="' + (done ? 'okc' : 'lmut') + '" style="margin-top:6px;font-size:12.5px">' + (done ? (i ? 'Mutated ' + ago(ev[i] * 1000) : 'Born ' + ago(data.job.createdAt)) : 'Dormant') + '</div>' +
          (w ? '<div class="okc" style="font-size:12.5px;margin-top:2px">' + w.count + ' witness' + (w.count === 1 ? '' : 'es') + '</div>' : '') +
          (done && i ? '<div class="lrow" style="justify-content:center;margin:8px 0 0"><a class="cardlink" target="_blank" rel="noopener" href="/card/' + esc(mint) + '/' + i + '.svg">Card</a><a class="cardlink" href="#" data-png="' + i + '">PNG</a></div>' : '') + '</div>';
      }).join('') + '</div></section>';
    h += '<section id="comm"></section>';
    h += '<section><h2>Details</h2><div class="box hud lbox lmut" style="line-height:1.9">Pool <span class="mono2">' + esc(data.job.pool) + '</span><br>Links: <a target="_blank" rel="noopener" href="https://explorer.solana.com/address/' + esc(mint) + (window.MUTANT_NET === 'mainnet' ? '' : '?cluster=devnet') + '">token</a> · <a target="_blank" rel="noopener" href="https://explorer.solana.com/address/' + esc(data.job.pool) + (window.MUTANT_NET === 'mainnet' ? '' : '?cluster=devnet') + '">pool</a> · <a href="/creature/' + esc(mint) + '.svg">image</a> · <span id="openin"></span><br>' +
      'What the coin image does: the metadata the wallet reads is hosted by this site, so the picture can follow the coin\'s form. That is our word, not something the chain enforces.</div><pre id="clog" class="llog">Ready.</pre></section>';
    var keep = document.getElementById('clog') ? document.getElementById('clog').textContent : null;
    var tx = document.getElementById('rmtext'), keepTx = tx ? tx.value : ''; root.innerHTML = h; if (keep) document.getElementById('clog').textContent = keep; if (window.OpenIn) { OpenIn.mount(document.getElementById('openin'), mint, data.job.pool); OpenIn.mount(document.getElementById('openin-top'), mint, data.job.pool); } drawTrade(); drawComm(keepTx);
  }

  // Turns the card into a PNG in the browser (no server image tools needed) so it can be posted anywhere.
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-png]'); if (!a) return; e.preventDefault();
    fetch('/card/' + mint + '/' + a.getAttribute('data-png') + '.svg').then(function (r) { return r.text(); }).then(function (svg) {
      var url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), img = new Image();
      img.onload = function () { var cv = document.createElement('canvas'); cv.width = 1200; cv.height = 630; cv.getContext('2d').drawImage(img, 0, 0, 1200, 630); URL.revokeObjectURL(url);
        cv.toBlob(function (b) { var l = document.createElement('a'); l.href = URL.createObjectURL(b); l.download = 'mutant-' + data.job.symbol + '-phase-' + a.getAttribute('data-png') + '.png'; l.click(); }, 'image/png'); };
      img.onerror = function () { say('ERROR making the PNG; use the Card link and save the image'); }; img.src = url;
    });
  });

  async function drawTrade() {
    var w = document.getElementById('cw'); if (!w) return;
    if (!L) { w.textContent = 'The trade code has not loaded.'; return; }
    if (!addr) { w.innerHTML = provider() ? '<div class="lrow"><button type="button" class="p" id="cc">Connect wallet</button></div><div>' + (window.MUTANT_NET === 'mainnet' ? 'Mainnet: real SOL.' : 'Use a wallet set to devnet.') + '</div>' : '<span class="warn">No Solana wallet found in this browser.</span>'; if (document.getElementById('cc')) document.getElementById('cc').onclick = connect; return; }
    await window.MutantConfig; var bal = await L.balanceSol(addr).catch(function () { return null; });
    w.innerHTML = '<div class="mono2">' + esc(addr) + '</div><div>' + (bal === null ? '' : bal.toFixed(3) + ' SOL') + '</div><div class="lrow"><input id="bs" value="0.5" size="4" aria-label="SOL to buy"><button type="button" id="bb">Buy</button><select id="sp" aria-label="Share to sell"><option value="25">25%</option><option value="50">50%</option><option value="100" selected>100%</option></select><button type="button" id="sb">Sell</button></div>' +
      '<div class="lmut">Buy and sell only work before the coin graduates.</div>';
    document.getElementById('bb').onclick = function () { trade('buy'); };
    document.getElementById('sb').onclick = function () { if (confirm('Sell ' + document.getElementById('sp').value + '% of your tokens of this coin?')) trade('sell'); };
  }
  async function trade(kind) {
    if (busy) return; busy = true;
    try {
      if (!platform) { var c = await window.MutantConfig; platform = c.platform; }
      if (!platform) throw new Error('The server has no PLATFORM_ID set yet.');
      var r = kind === 'buy' ? await L.buyMore({ wallet: wallet, user: addr, platform: platform, mint: mint, sol: +document.getElementById('bs').value }, step)
        : await L.sellMore({ wallet: wallet, user: addr, platform: platform, mint: mint, percent: +document.getElementById('sp').value }, step);
      say(kind + ' done ' + r.join(' '));
    } catch (e) { say('ERROR ' + kind + ': ' + (e && e.message || e)); }
    busy = false; drawTrade(); load();
  }
  function connect() { return window.MutantWallet.connect(); }
  window.addEventListener('mutant-wallet', function (e) { wallet = e.detail.wallet; addr = e.detail.addr; if (!addr) { tok = null; room = null; try { sessionStorage.removeItem('mt-' + mint); } catch (x) {} } drawTrade(); if (data) drawComm(); });
  function load() {
    fetch('/api/coin/' + mint).then(function (r) { if (!r.ok) throw new Error(r.status === 404 ? 'This server is not watching that coin.' : 'Could not load the coin.'); return r.json(); })
      .then(function (d) { data = d; draw(); refreshComm(false); }).catch(function (e) { if (!data) root.innerHTML = '<p class="bad" style="padding:40px 0">' + esc(e.message) + ' <a href="/">Back</a></p>'; });
  }
  var g0 = window.MutantWallet.get(); wallet = g0.wallet; addr = g0.addr;

  // ---- holder room, drop ledger, vote, vesting schedule (Phases 2 and 3) ----
  var tok = null, room = null, drop = null, vote = null, commErr = '', lastComm = 0, dropBusy = false;
  try { tok = sessionStorage.getItem('mt-' + mint); } catch (e) {}
  function api(method, url, body) {
    var h = { 'content-type': 'application/json' }; if (tok) h.authorization = 'Bearer ' + tok;
    return fetch(url, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var er = new Error(j.error || 'Request failed'); er.status = r.status; throw er; } return j; }); });
  }
  function b64(u8) { var t = ''; for (var i = 0; i < u8.length; i++) t += String.fromCharCode(u8[i]); return btoa(t); }
  async function signIn() {
    commErr = '';
    try {
      if (!wallet || !addr) await connect(); if (!wallet || !addr) throw new Error('Connect your wallet first.');
      if (!wallet.signMessage) throw new Error('This wallet cannot sign messages.');
      var ch = await api('POST', '/api/auth/challenge', { mint: mint, owner: addr });
      var out = await wallet.signMessage(new TextEncoder().encode(ch.message), 'utf8'), sig = out.signature || out;
      var r = await api('POST', '/api/auth/login', { mint: mint, owner: addr, nonce: ch.nonce, signature: b64(sig) });
      tok = r.token; try { sessionStorage.setItem('mt-' + mint, tok); } catch (e) {}
    } catch (e) { commErr = e.message || 'Sign-in failed'; }
    refreshComm(true);
  }
  function refreshComm(force) {
    if (!data) return; if (!force && Date.now() - lastComm < 9000) return; lastComm = Date.now();
    var st = data.progress.state.stage, jobs = [];
    if (st >= 2) jobs.push(api('GET', '/api/drop/' + mint).then(function (d) { drop = d; }).catch(function () {}));
    if (st >= 3) jobs.push(api('GET', '/api/vote/' + mint).then(function (d) { vote = d; }).catch(function () {}));
    if (st >= 2 && tok) jobs.push(api('GET', '/api/room/' + mint).then(function (d) { room = d; }).catch(function (e) { if (e.status === 401) { tok = null; try { sessionStorage.removeItem('mt-' + mint); } catch (x) {} } room = null; }));
    Promise.all(jobs).then(function () { drawComm(); });
  }

  function dropPay() {
    var h = '<div style="margin-top:14px;border-top:1px solid var(--line);padding-top:12px"><b>Pay a drop</b>';
    var lead = vote && vote.available && vote.options && vote.options.slice().sort(function (a, b) { return b.pct - a.pct; })[0];
    if (lead && lead.pct > 0) h += '<div class="lmut" style="font-size:12.5px">Vote so far: ' + esc(lead.label) + ' (' + lead.pct + '%). The vote is advice; whoever pays decides.</div>';
    if (!tok) h += '<div class="lrow" style="margin-top:8px"><button type="button" class="p sibtn">Sign in with wallet</button></div><div class="lmut" style="font-size:12.5px">Signing in proves the wallet is yours. It is a free message, not a transaction.</div>';
    else h += '<div class="lrow" style="margin-top:8px"><input id="dsol" value="0.05" size="5" aria-label="SOL to share"' + (dropBusy ? ' disabled' : '') + '> <span class="lmut">SOL</span><button type="button" class="p" id="dgo"' + (dropBusy ? ' disabled' : '') + '>' + (dropBusy ? 'Working…' : 'Pay drop') + '</button></div>' +
      '<div class="lmut" style="font-size:12.5px">Paid from your wallet, split by the shares above. Wallets whose share is under 0.001 SOL are left out. Your wallet asks you to approve each batch of up to 15 payments.</div>';
    if (drop.drops && drop.drops.length) h += '<div style="margin-top:10px;font-size:13px;line-height:1.7">' + drop.drops.map(function (d) {
      return '<div>' + d.sol.toFixed(3) + ' SOL to ' + d.recipients + ' wallet' + (d.recipients === 1 ? '' : 's') + ' by <span class="mono2">' + esc(d.funder) + '</span> · ' + (d.paid === d.batches ? '<span class="okc">paid</span>' : d.paid + ' of ' + d.batches + ' paid') +
        d.sigs.map(function (g, i) { return ' <a target="_blank" rel="noopener" href="https://explorer.solana.com/tx/' + esc(g) + (window.MUTANT_NET === 'mainnet' ? '' : '?cluster=devnet') + '">tx' + (i + 1) + '</a>'; }).join('') +
        (d.mine && d.paid < d.batches && !dropBusy ? ' <a class="cardlink" href="#" data-finish="' + esc(d.id) + '">Finish</a>' : '') + '</div>'; }).join('') + '</div>';
    return h + '</div>';
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function payDrop(resumeId) {
    commErr = ''; dropBusy = true; var amt = (document.getElementById('dsol') || {}).value; drawComm();
    try {
      if (!L || !L.dropSol) throw new Error('The wallet code has not loaded.');
      if (!wallet || !addr) throw new Error('Connect your wallet first.');
      var plan;
      if (resumeId) plan = await api('POST', '/api/drop/' + mint + '/record', { id: resumeId, resume: true });
      else {
        var sol = parseFloat(amt); if (!(sol >= 0.01)) throw new Error('Pick at least 0.01 SOL.');
        plan = await api('POST', '/api/drop/' + mint + '/plan', { lamports: Math.round(sol * 1e9) });
        say('Drop planned: ' + plan.sol.toFixed(3) + ' SOL to ' + plan.recipients + ' wallets' + (plan.skipped ? ' (' + plan.skipped + ' too small, left out)' : ''));
      }
      if (plan.funder !== addr) throw new Error('Connect the wallet you signed in with (' + plan.funder.slice(0, 4) + '…' + plan.funder.slice(-4) + ').');
      var todo = plan.batches.filter(function (b) { return !b.sig; });
      if (resumeId && todo.length && !confirm('The chain shows no earlier payment for ' + todo.length + ' batch' + (todo.length === 1 ? '' : 'es') + ' of this drop. Check your wallet history for a payment you already sent. Send ' + (todo.length === 1 ? 'it' : 'them') + ' now?')) { say('Finish cancelled'); dropBusy = false; refreshComm(true); return; }
      if (resumeId && !todo.length) say('Found your earlier payment and recorded it. Nothing more to send.');
      for (var i = 0; i < todo.length; i++) {
        var b = todo[i], sig = await L.dropSol({ wallet: wallet, user: addr, transfers: b.transfers, label: 'Drop batch ' + (b.index + 1) + ' of ' + plan.batches.length }, step);
        for (var n = 0; ; n++) {
          try { await api('POST', '/api/drop/' + mint + '/record', { id: plan.id, batch: b.index, signature: sig }); break; }
          catch (e) { if (n >= 5) throw new Error('Paid on chain (' + sig + ') but could not record it: ' + e.message + ' Press Finish on the drop: it checks the chain first and will not pay this batch again.'); await wait(2500); }
        }
      }
      say('Drop paid');
    } catch (e) { commErr = e.message || 'Drop failed'; say('ERROR ' + commErr); }
    dropBusy = false; refreshComm(true);
  }
  function drawComm(keepTx) {
    var el = document.getElementById('comm'); if (!el || !data) return;
    var st = data.progress.state.stage, p = data.path, h = '';
    var tx = document.getElementById('rmtext'); if (keepTx === undefined) keepTx = tx ? tx.value : ''; var dsOld = document.getElementById('dsol'), keepDs = dsOld ? dsOld.value : null;
    var login = tok ? '' : '<div class="lrow"><button type="button" class="p sibtn">Sign in with wallet</button></div><div class="lmut" style="font-size:12.5px">You sign a short message. It proves you own the wallet and cannot move funds. The wallet must hold this coin.</div>';
    h += '<h2>Holder room and drop</h2><div class="two"><div class="box hud lbox"><h3>Holder room</h3>';
    if (st < 2) h += '<div class="lmut">Opens at Phase 2 (' + esc(p.stages[2].name) + ').</div>';
    else if (!tok) h += login;
    else if (!room) h += '<div class="lmut">Loading…</div>';
    else h += '<div style="max-height:220px;overflow:auto;font-size:13.5px;line-height:1.6">' + (room.messages.length ? room.messages.map(function (m) { return '<div><span class="mono2 lmut">' + esc(m.from) + '</span> ' + esc(m.text) + '</div>'; }).join('') : '<span class="lmut">No messages yet.</span>') + '</div>' +
      '<div class="lrow" style="margin-top:10px"><input id="rmtext" maxlength="280" placeholder="Say something to the other holders" style="flex:1;min-width:0"><button type="button" class="p" id="rmsend">Send</button></div>';
    if (commErr) h += '<div class="bad" style="margin-top:8px;font-size:13px">' + esc(commErr) + '</div>';
    h += '</div><div class="box hud lbox"><h3>Drop ledger</h3>';
    if (st < 2) h += '<div class="lmut">Opens at Phase 2.</div>';
    else if (!drop || !drop.ready) h += '<div class="lmut">Waiting for the Phase 1 and Phase 2 witness lists.</div>';
    else h += '<div class="lmut">' + drop.eligible + ' wallet' + (drop.eligible === 1 ? '' : 's') + ' held through Phase 1 and Phase 2. Share = the smaller of the two balances.</div>' +
      (drop.you ? '<div style="margin:8px 0;font-weight:600">Your share: ' + drop.you.share + '%</div>' : '') +
      '<div style="font-size:13px;line-height:1.7;max-height:150px;overflow:auto">' + drop.entries.map(function (e) { return '<div><span class="mono2">' + esc(e.owner) + '</span> ' + e.share + '%</div>'; }).join('') + '</div>' +
      '<div class="warn" style="margin-top:8px;font-size:12.5px">' + esc(drop.pool.note) + '</div>' + dropPay();
    if (commErr && drop && drop.ready) h += '<div class="bad" style="margin-top:8px;font-size:13px">' + esc(commErr) + '</div>';
    h += '</div></div>';
    h += '<h2 style="margin-top:28px">The vote and the vesting schedule</h2><div class="two"><div class="box hud lbox"><h3>Holder vote</h3>';
    if (st < 3) h += '<div class="lmut">Opens at Phase 3 (' + esc(p.stages[3].name) + '). Only wallets holding the coin then can vote, weighted by balance.</div>';
    else if (!vote || !vote.available) h += '<div class="lmut">Loading…</div>';
    else {
      h += '<div class="lmut">' + (vote.open ? 'Open until ' + new Date(vote.closesAt * 1000).toLocaleString() : 'Closed') + ' · ' + vote.voters + ' voter' + (vote.voters === 1 ? '' : 's') + '</div>';
      h += vote.options.map(function (o) { return '<div style="margin-top:10px"><div class="lrow" style="justify-content:space-between"><b>' + esc(o.label) + (vote.yours === o.id ? ' <span class="okc">(your vote)</span>' : '') + '</b><span>' + o.pct + '%</span></div><div class="bar" style="margin:4px 0"><i style="width:' + o.pct + '%"></i></div>' + (vote.open ? '<a class="cardlink" href="#" data-vote="' + esc(o.id) + '">Vote</a>' : '') + '</div>'; }).join('');
      if (vote.open && !tok) h += '<div style="margin-top:12px">' + login + '</div>';
      h += '<div class="warn" style="margin-top:10px;font-size:12.5px">The vote is recorded and counted. Nothing acts on the result yet, because no reward pool exists.</div>';
    }
    h += '</div><div class="box hud lbox"><h3>Creator vesting schedule</h3>';
    var tr = p.creatorTranches || [];
    h += tr.map(function (f, i) { var open = i <= st; return '<div class="lrow" style="justify-content:space-between"><span>' + esc(p.stages[i].name) + '</span><span class="' + (open ? 'okc' : 'lmut') + '">' + Math.round(f * 100) + '% ' + (open ? 'unlocked' : 'locked') + '</span></div>'; }).join('');
    h += '<div class="warn" style="margin-top:10px;font-size:12.5px">Schedule only. Tokens are not held in an on-chain escrow yet, so this is not enforced.</div></div></div>';
    el.innerHTML = h; var dsNew = document.getElementById('dsol'); if (dsNew && keepDs !== null) dsNew.value = keepDs;
    Array.prototype.forEach.call(el.querySelectorAll('.sibtn'), function (b) { b.onclick = signIn; });
    var dg = document.getElementById('dgo'); if (dg) dg.onclick = function () { payDrop(null); };
    Array.prototype.forEach.call(el.querySelectorAll('[data-finish]'), function (a) { a.onclick = function (ev) { ev.preventDefault(); payDrop(a.getAttribute('data-finish')); }; });
    var nt = document.getElementById('rmtext'); if (nt) nt.value = keepTx || '';
    var sb = document.getElementById('rmsend'); if (sb) sb.onclick = function () {
      var t = nt.value; if (!t.trim()) return; commErr = '';
      api('POST', '/api/room/' + mint, { text: t }).then(function () { nt.value = ''; refreshComm(true); }).catch(function (e) { commErr = e.message; drawComm(t); });
    };
    Array.prototype.forEach.call(el.querySelectorAll('[data-vote]'), function (a) { a.onclick = function (ev) {
      ev.preventDefault(); commErr = '';
      if (!tok) { signIn().then(function () { if (tok) a.click(); }); return; }
      api('POST', '/api/vote/' + mint, { option: a.getAttribute('data-vote') }).then(function () { refreshComm(true); }).catch(function (e) { commErr = e.message; alert(e.message); });
    }; });
  }
  setInterval(function () { refreshComm(false); }, 10000);
  load(); setInterval(load, 10000);
})();
