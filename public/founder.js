// The home page card. It shows the pad's founder coin live (set with FOUNDER_MINT on the server). With no founder coin it shows a sample,
// and says so, built from the real mutation thresholds.
(function () {
  var el = document.getElementById('founder'), G = window.MutantGenome; if (!el || !G) return;
  var esc = function (t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function card(o) {
    var st = o.stage, stages = o.path.stages, n = stages.length, next = stages[st + 1], cur = stages[st], gn = G.genomeFromMint(o.mint, { founder: !!o.live });
    var lo = cur.threshold || 0, fill = next ? Math.max(2, Math.min(100, Math.round(((o.cap || 0) - lo) / (next.threshold - lo) * 100))) : 100;
    var tag = o.live ? '<span class="pill">Founder coin</span>' : '<span class="pill" style="background:transparent;color:var(--mut,#9aa0c8);border:1px solid var(--line2)">Sample</span>';
    var inner = '<figure class="big">' + G.creatureSvg(gn, G.formFor(st, n)) + '</figure><div class="card hud"><div class="row"><span class="mono">' + (o.live ? 'The pad\'s first coin' : 'Sample specimen') + '</span>' + tag + '</div>' +
      '<div class="name">' + (o.live ? esc(o.name) + ' <span class="mut" style="font-size:.6em">$' + esc(o.symbol) + '</span>' : '$SPORE') + '</div>' +
      '<div class="mut" style="font-size:14px">' + esc(cur.name) + (o.cap != null ? ' · market cap <span style="color:var(--txt);font-family:var(--mono)">' + Number(o.cap).toFixed(2) + ' SOL</span>' : '') + (o.live ? '' : ' (sample)') + '</div>' +
      '<div class="bar"><i style="width:' + fill + '%"></i></div><div class="bl"><span>' + (cur.threshold || 0) + ' SOL</span><span>' + (next ? fill + '%' : 'final form') + '</span><span>' + (next ? next.threshold + ' SOL' : '') + '</span></div>' +
      '<div class="next"><div class="mono">' + (next ? 'Next mutation: ' + esc(next.name) : 'Fully evolved') + '</div><div style="font-weight:600;margin-top:4px">' + esc((next || cur).unlock.title) + '</div>' +
      '<div class="mut" style="font-size:13px;margin-top:2px">' + (o.live ? 'The market cap has to hold above the line for a set time first.' : 'Real thresholds, made-up coin. Launch one to see yours here.') + '</div></div></div>';
    el.innerHTML = o.live ? '<a href="/coin/' + esc(o.mint) + '" style="color:inherit;text-decoration:none;display:contents" aria-label="Open ' + esc(o.name) + '">' + inner + '</a>' : inner;
  }
  function sample() {
    fetch('/paths/devnet-fast.json').then(function (r) { return r.json(); }).then(function (p) { card({ live: false, mint: 'MUTANT-SAMPLE', path: p, stage: 1, cap: 2.4, name: '', symbol: '' }); }).catch(function () { el.textContent = ''; });
  }
  function live(mint) {
    fetch('/api/coin/' + encodeURIComponent(mint)).then(function (r) { if (!r.ok) throw new Error('no'); return r.json(); }).then(function (d) {
      var s = d.progress.samples, last = s[s.length - 1];
      card({ live: true, mint: d.job.mint, name: d.job.name, symbol: d.job.symbol, path: d.path, stage: d.progress.state.stage, cap: last ? last.cap : null });
    }).catch(sample);
  }
  function load() { fetch('/api/config').then(function (r) { return r.json(); }).then(function (c) { if (c.founder) live(c.founder); else sample(); }).catch(sample); }
  load(); setInterval(load, 20000);
})();
