// Coin page: one coin's creature, genome, stage progress, mutation history, and a wallet to buy or sell. Reads /api/coin/<mint>.
(function () {
  var mint = location.pathname.split('/').pop(), G = window.MutantGenome, L = window.MutantLaunch, data = null, wallet = null, addr = null, platform = null, busy = false;
  var root = document.getElementById('coinpage');
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function ago(ms) { var s = Math.max(0, Math.round((Date.now() - ms) / 1000)); return s < 90 ? s + ' s ago' : s < 5400 ? Math.round(s / 60) + ' min ago' : Math.round(s / 3600) + ' h ago'; }
  function provider() { return window.phantom && window.phantom.solana || window.solana; }
  function say(t) { var l = document.getElementById('clog'); if (l) l.textContent = new Date().toLocaleTimeString() + '  ' + t + '\n' + l.textContent; }
  function step(label) { say(label); return function (state, detail) { say('  ' + (state === 'err' ? 'ERROR ' : '') + label + (detail ? ': ' + detail : '')); }; }

  function draw() {
    if (!data) return;
    var p = data.path, st = data.progress.state.stage, n = p.stages.length, gn = G.genomeFromMint(mint), last = data.progress.samples[data.progress.samples.length - 1];
    var cur = p.stages[st], next = p.stages[st + 1], forms = function (i) { return G.formFor(i, n); };
    var pct = next && last ? Math.max(0, Math.min(100, Math.round((last.cap - cur.threshold) / (next.threshold - cur.threshold) * 100))) : (next ? 0 : 100);
    var ev = {}; data.progress.events.forEach(function (e) { ev[e.stage] = e.t; });
    var h = '<header class="hero" style="padding:40px 0 10px"><div class="r" style="align-items:center"><div><div class="mono">' + esc(p.name) + ' path · devnet</div><h1 style="margin:6px 0">' + esc(data.job.name) + ' <span class="grad">$' + esc(data.job.symbol) + '</span></h1>' +
      '<div class="mono2 lmut">' + esc(mint) + '</div>' +
      '<div class="lrow" style="margin-top:14px">' + gn.traits.map(function (t) { return '<span class="pill" style="background:#15122b;color:var(--txt);border:1px solid var(--line2)">' + esc(t[0]) + ': ' + esc(t[1]) + '</span>'; }).join('') + '</div>' +
      '<p class="lmut" style="margin-top:12px">Genome computed from the mint address. It never changes; only the form does.</p></div>' +
      '<figure class="big" id="hero" style="margin:0">' + G.creatureSvg(gn, forms(st)) + '</figure></div></header>';
    h += '<section style="padding-top:10px"><div class="two"><div class="box hud lbox"><h3>Now</h3><div style="font:700 22px var(--head)">' + esc(cur.name) + '</div>' +
      '<div class="lmut">' + (last ? 'Market cap <b style="color:var(--txt)">' + last.cap.toFixed(3) + ' SOL</b> · liquidity ' + last.liquidity.toFixed(2) + ' SOL' : 'Waiting for the first reading…') + '</div>' +
      (next ? '<div class="bar" style="margin:12px 0 4px"><i style="width:' + pct + '%"></i></div><div class="lmut">Next: <b style="color:var(--txt)">' + esc(next.name) + '</b> at ' + next.threshold + ' SOL, held for ' + p.holdSeconds + ' s (' + Math.round(p.minFractionAbove * 100) + '% of the window)</div>' : '<div class="lmut" style="margin-top:10px">Final form reached.</div>') +
      '<div class="' + (data.progress.lastError ? 'bad' : 'lmut') + '" style="margin-top:8px;font-size:13px">' + esc(data.progress.lastError || data.progress.lastReason || '') + '</div></div>' +
      '<div class="box hud lbox"><h3>Trade</h3><div id="cw" class="lmut"></div></div></div></section>';
    h += '<section><h2>Mutations</h2><p class="sub">Each form unlocks when its market cap threshold holds. A stage reached stays, even if the price falls.</p><div class="stagegrid">' +
      p.stages.map(function (s, i) {
        var done = i <= st, w = data.witnesses && data.witnesses[i], ships = s.unlock.ships !== false;
        return '<div class="stagecard hud' + (done ? '' : ' dormant') + '"><div style="height:120px">' + G.creatureSvg(gn, forms(i)) + '</div><b>' + esc(s.name) + '</b><div class="lmut">' + (i ? s.threshold + ' SOL cap' : 'At launch') + '</div>' +
          '<div style="margin-top:6px;font-weight:600">' + esc(s.unlock.title) + '</div><div class="lmut" style="font-size:12.5px;margin-top:2px">' + esc(s.unlock.desc) + '</div>' +
          '<div style="margin-top:6px"><span class="tag ' + (ships ? 'live' : 'soon') + '">' + (ships ? 'Live' : 'Planned') + '</span></div>' +
          '<div class="' + (done ? 'okc' : 'lmut') + '" style="margin-top:6px;font-size:12.5px">' + (done ? (i ? 'Mutated ' + ago(ev[i] * 1000) : 'Born ' + ago(data.job.createdAt)) : 'Dormant') + '</div>' +
          (w ? '<div class="okc" style="font-size:12.5px;margin-top:2px">' + w.count + ' witness' + (w.count === 1 ? '' : 'es') + '</div>' : '') +
          (done && i ? '<div class="lrow" style="justify-content:center;margin:8px 0 0"><a class="cardlink" target="_blank" rel="noopener" href="/card/' + esc(mint) + '/' + i + '.svg">Card</a><a class="cardlink" href="#" data-png="' + i + '">PNG</a></div>' : '') + '</div>';
      }).join('') + '</div></section>';
    h += '<section><h2>Details</h2><div class="box hud lbox lmut" style="line-height:1.9">Pool <span class="mono2">' + esc(data.job.pool) + '</span><br>Links: <a target="_blank" rel="noopener" href="https://explorer.solana.com/address/' + esc(mint) + '?cluster=devnet">token</a> · <a target="_blank" rel="noopener" href="https://explorer.solana.com/address/' + esc(data.job.pool) + '?cluster=devnet">pool</a> · <a href="/creature/' + esc(mint) + '.svg">image</a><br>' +
      'What the coin image does: the metadata the wallet reads is hosted by this site, so the picture can follow the coin\'s form. That is our word, not something the chain enforces.</div><pre id="clog" class="llog">Ready.</pre></section>';
    var keep = document.getElementById('clog') ? document.getElementById('clog').textContent : null;
    root.innerHTML = h; if (keep) document.getElementById('clog').textContent = keep; drawTrade();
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
    if (!addr) { w.innerHTML = provider() ? '<div class="lrow"><button type="button" class="p" id="cc">Connect wallet</button></div><div>Use a wallet set to devnet.</div>' : '<span class="warn">No Solana wallet found in this browser.</span>'; if (document.getElementById('cc')) document.getElementById('cc').onclick = connect; return; }
    var bal = await L.balanceSol(addr).catch(function () { return null; });
    w.innerHTML = '<div class="mono2">' + esc(addr) + '</div><div>' + (bal === null ? '' : bal.toFixed(3) + ' SOL') + '</div><div class="lrow"><input id="bs" value="0.5" size="4" aria-label="SOL to buy"><button type="button" id="bb">Buy</button><select id="sp" aria-label="Share to sell"><option value="25">25%</option><option value="50">50%</option><option value="100" selected>100%</option></select><button type="button" id="sb">Sell</button></div>' +
      '<div class="lmut">Buy and sell only work before the coin graduates.</div>';
    document.getElementById('bb').onclick = function () { trade('buy'); };
    document.getElementById('sb').onclick = function () { if (confirm('Sell ' + document.getElementById('sp').value + '% of your tokens of this coin?')) trade('sell'); };
  }
  async function trade(kind) {
    if (busy) return; busy = true;
    try {
      if (!platform) { var c = await (await fetch('/api/config')).json(); platform = c.platform; if (c.rpc) window.MUTANT_RPC = c.rpc; }
      if (!platform) throw new Error('The server has no PLATFORM_ID set yet.');
      var r = kind === 'buy' ? await L.buyMore({ wallet: wallet, user: addr, platform: platform, mint: mint, sol: +document.getElementById('bs').value }, step)
        : await L.sellMore({ wallet: wallet, user: addr, platform: platform, mint: mint, percent: +document.getElementById('sp').value }, step);
      say(kind + ' done ' + r.join(' '));
    } catch (e) { say('ERROR ' + kind + ': ' + (e && e.message || e)); }
    busy = false; drawTrade(); load();
  }
  async function connect() {
    var p = provider(); if (!p) return;
    try { var r = await p.connect(); wallet = p; addr = r.publicKey.toString(); } catch (e) { say('ERROR connect: ' + (e && e.message || 'cancelled')); }
    drawTrade();
  }
  function load() {
    fetch('/api/coin/' + mint).then(function (r) { if (!r.ok) throw new Error(r.status === 404 ? 'This server is not watching that coin.' : 'Could not load the coin.'); return r.json(); })
      .then(function (d) { data = d; draw(); }).catch(function (e) { if (!data) root.innerHTML = '<p class="bad" style="padding:40px 0">' + esc(e.message) + ' <a href="/">Back</a></p>'; });
  }
  var p0 = provider(); if (p0 && p0.connect && L) p0.connect({ onlyIfTrusted: true }).then(function (r) { wallet = p0; addr = r.publicKey.toString(); drawTrade(); }, function () {});
  load(); setInterval(load, 10000);
})();
