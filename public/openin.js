// "Open in" dropdown for a coin: GMGN and the other mainnet trackers, plus the explorers.
// On devnet the mainnet sites cannot see the coin, so they are listed but greyed out and say so.
(function () {
  var net = null, wait = null;
  function network() { if (net) return Promise.resolve(net); return (wait = wait || fetch('/api/config').then(function (r) { return r.json(); }).then(function (c) { return (net = c.network || 'devnet'); }).catch(function () { return (net = 'devnet'); })); }
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function items(mint, pool, n) {
    var dev = n !== 'mainnet', cl = dev ? '?cluster=devnet' : '';
    return {
      trackers: [
        ['GMGN', 'https://gmgn.ai/sol/token/' + mint],
        ['Dexscreener', 'https://dexscreener.com/solana/' + mint],
        ['Birdeye', 'https://birdeye.so/token/' + mint + '?chain=solana'],
        ['Raydium LaunchLab', 'https://raydium.io/launchpad/token/?mint=' + mint]
      ].map(function (x) { return { name: x[0], url: x[1], off: dev }; }),
      explorers: [
        ['Solana Explorer', 'https://explorer.solana.com/address/' + mint + cl],
        ['Solscan', 'https://solscan.io/token/' + mint + cl]
      ].map(function (x) { return { name: x[0], url: x[1], off: false }; })
    };
  }
  function render(mint, pool, n, id) {
    var it = items(mint, pool, n), row = function (x) { return x.off ? '<span class="oi off" title="Mainnet only: this coin is on devnet">' + esc(x.name) + ' <i>mainnet only</i></span>' : '<a class="oi" target="_blank" rel="noopener" href="' + esc(x.url) + '">' + esc(x.name) + '</a>'; };
    return '<details class="openin" data-for="' + esc(id || '') + '"><summary>Open in…</summary><div class="oimenu">' + it.trackers.map(row).join('') + '<hr>' + it.explorers.map(row).join('') + '</div></details>';
  }
  var openFor = {}; // pages redraw themselves every few seconds; this keeps an open menu open
  document.addEventListener('toggle', function (e) { if (e.target && e.target.classList && e.target.classList.contains('openin')) openFor[e.target.getAttribute('data-for')] = e.target.open; }, true);
  document.addEventListener('click', function (e) { document.querySelectorAll('details.openin[open]').forEach(function (d) { if (!d.contains(e.target)) d.removeAttribute('open'); }); });
  window.OpenIn = { mount: function (el, mint, pool) { if (!el) return; network().then(function (n) { el.innerHTML = render(mint, pool, n, el.id); if (openFor[el.id]) el.querySelector('details').open = true; }); }, items: items };
})();
