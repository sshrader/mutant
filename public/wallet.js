// One shared wallet connection for every page. Renders the sidebar button and tells the page code when the wallet changes.
// The site's settings, fetched once. MUTANT_NET and MUTANT_RPC are set from it before any wallet code runs; await window.MutantConfig first.
window.MutantConfig = fetch('/api/config').then(function (r) { return r.json(); }).then(function (c) { window.MUTANT_NET = c.network === 'mainnet' ? 'mainnet' : 'devnet'; if (c.rpc) window.MUTANT_RPC = c.rpc; return c; }).catch(function () { window.MUTANT_NET = 'devnet'; return { network: 'devnet' }; });
(function () {
  var cur = { wallet: null, addr: null }, box = null;
  function provider() { return window.phantom && window.phantom.solana || window.solana; }
  function short(a) { return a.slice(0, 4) + '…' + a.slice(-4); }
  function emit() { window.dispatchEvent(new CustomEvent('mutant-wallet', { detail: cur })); render(); }
  function set(p, pk) { cur = pk ? { wallet: p, addr: pk.toString() } : { wallet: null, addr: null }; emit(); }
  var hooked = false;
  function hook(p) { if (hooked || !p.on) return; hooked = true; p.on('disconnect', function () { set(null, null); }); p.on('accountChanged', function (pk) { set(pk ? p : null, pk); }); }
  async function connect() {
    var p = provider(); if (!p) { alert('No Solana wallet found in this browser. Install Phantom or Solflare.'); return; }
    try { var r = await p.connect(); hook(p); set(p, r.publicKey); } catch (e) { /* cancelled */ }
  }
  function disconnect() { var p = cur.wallet; try { p && p.disconnect(); } catch (e) {} set(null, null); }
  async function render() {
    if (!box) return;
    if (!cur.addr) { box.innerHTML = '<button type="button" class="btn sm wbtn" id="wconn">Connect wallet</button>'; document.getElementById('wconn').onclick = connect; return; }
    box.innerHTML = '<div class="wbox"><span class="mono2">' + short(cur.addr) + '</span><span class="lmut" id="wbal"></span><a href="#" id="wdis" class="lmut">Disconnect</a></div>';
    document.getElementById('wdis').onclick = function (e) { e.preventDefault(); disconnect(); };
    try { var L = window.MutantLaunch, a = cur.addr; if (L) { var b = await L.balanceSol(a); var el = document.getElementById('wbal'); if (el && cur.addr === a) el.textContent = b.toFixed(3) + ' SOL'; } } catch (e) {}
  }
  window.MutantWallet = { get: function () { return cur; }, connect: connect, disconnect: disconnect, refresh: render };
  document.addEventListener('DOMContentLoaded', function () {
    box = document.getElementById('sidewallet'); render();
    var p = provider(); if (p && p.connect) p.connect({ onlyIfTrusted: true }).then(function (r) { hook(p); set(p, r.publicKey); }, function () {});
  });
})();

// The network label (sidebar pill, home hero tag, footer note) follows /api/config, so devnet says "Devnet test" and mainnet says "Beta".
(function () {
  window.MutantConfig.then(function (c) {
    var dev = c.network !== 'mainnet', text = dev ? 'Devnet test' : 'Beta';
    document.querySelectorAll('.net').forEach(function (e) { e.textContent = text; });
    var tag = document.querySelector('.l .tag'); if (tag && /beta|concept/i.test(tag.textContent)) tag.textContent = text;
    var f = document.querySelector('footer'); if (f && dev) f.textContent += ' This is a devnet test: coins here have no real value.';
  }).catch(function () {});
})();
