(function () {
  'use strict';
  // Sample data only: an illustrative token, not a real one. Thresholds are examples, not promises of price appreciation.
  var STAGES = [
    { name: 'Base', n: 0, cap: 'Launch', range: '$0 - $25K MC', tag: 'A new token is born.', unlock: 'Core token launched', desc: 'The token launches with its basic economics and its full evolution roadmap already committed on-chain.' },
    { name: 'Mutation I', n: 25000, cap: '$25K', range: '$25K - $100K MC', tag: 'DNA unlocked. New powers emerge.', unlock: 'First community event', desc: 'An on-chain event marker opens and shows on the tracker, giving holders the first shared moment.' },
    { name: 'Mutation II', n: 100000, cap: '$100K', range: '$100K - $500K MC', tag: 'Evolution accelerates. The community grows.', unlock: 'New visual identity', desc: 'The token image and name card switch to the version committed at launch.' },
    { name: 'Transcendence', n: 500000, cap: '$500K', range: '$500K - $1M MC', tag: 'A higher form. Greater utility.', unlock: 'Reward mechanism', desc: 'A reward pool opens for holders, funded by a share of fees set at launch.' },
    { name: 'Ascension', n: 1000000, cap: '$1M', range: '$1M+ MC', tag: 'The final form.', unlock: 'Governance and a new ecosystem feature', desc: 'Holders can vote on a limited set of options fixed at launch, and one last feature switches on.' }
  ];
  var SAMPLE_CAP = 142000, picked = 2, uid = 0;
  var $ = function (id) { return document.getElementById(id) || document.createElement('div'); };
  var G = '#39ff88', V = '#9d5cff', GOLD = '#ffd35a';
  function helix(cx, amp, y0, y1, turns, ph) { var d = '', n = 40, i, y, x; for (i = 0; i <= n; i++) { y = y0 + (y1 - y0) * i / n; x = cx + amp * Math.sin(i / n * turns * 6.283 + ph); d += (i ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1); } return d; }
  // An original creature that evolves across five stages: seed-like spore -> DNA-wrapped -> crystal-backed -> horned -> winged and crowned.
  function creature(n) {
    var id = 'c' + (uid++), P = [['#e4ffa8', '#5aa82a'], ['#8affbf', '#18935a'], ['#7ff0e0', '#5a30d8'], ['#c4a0ff', '#3b1596'], ['#e6ccff', '#2c0f72']][n], s = [0.8, 0.9, 1, 1.05, 1.1][n];
    var o = '<svg viewBox="-26 0 272 240" role="img" aria-label="Creature, stage ' + (n + 1) + ' of 5"><defs>' +
      '<radialGradient id="b' + id + '" cx="40%" cy="30%" r="80%"><stop offset="0" stop-color="' + P[0] + '"/><stop offset="1" stop-color="' + P[1] + '"/></radialGradient>' +
      '<linearGradient id="k' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + G + '"/><stop offset="1" stop-color="' + V + '"/></linearGradient></defs>';
    o += '<ellipse cx="110" cy="216" rx="90" ry="16" fill="#0a0716" stroke="#2a1f4d"/><ellipse cx="110" cy="208" rx="72" ry="12" fill="#120b26" stroke="' + (n ? G : '#3b3560') + '" stroke-width="2"/><ellipse cx="110" cy="206" rx="54" ry="8" fill="none" stroke="' + V + '" opacity=".7"/>';
    o += '<g class="art" transform="translate(110 200) scale(' + s + ') translate(-110 -200)">';
    if (n >= 4) { var w = '56,130 6,66 20,118 2,130 24,152 12,180 62,162'; o += '<polygon points="' + w + '" fill="url(#k' + id + ')" opacity=".55" stroke="' + V + '"/><g transform="translate(220 0) scale(-1 1)"><polygon points="' + w + '" fill="url(#k' + id + ')" opacity=".55" stroke="' + V + '"/></g><ellipse cx="110" cy="130" rx="100" ry="26" fill="none" stroke="' + GOLD + '" stroke-width="1.5" stroke-dasharray="6 5" opacity=".8" transform="rotate(-18 110 130)"/>'; }
    if (n >= 2) ['64,124 40,78 86,102', '156,124 180,78 134,102', '58,156 28,134 66,134', '162,156 192,134 154,134'].forEach(function (p) { o += '<polygon points="' + p + '" fill="url(#k' + id + ')" stroke="#d6ffe8" stroke-opacity=".7" stroke-width="1"/>'; });
    if (n >= 3) { var h = 'M84 86 C70 62 60 52 50 30 C72 38 92 58 98 84Z'; o += '<path d="' + h + '" fill="url(#k' + id + ')" stroke="#d6ffe8" stroke-opacity=".6"/><g transform="translate(220 0) scale(-1 1)"><path d="' + h + '" fill="url(#k' + id + ')" stroke="#d6ffe8" stroke-opacity=".6"/></g>'; }
    o += '<path d="M110 70 C150 70 168 105 164 140 C160 175 135 192 110 192 C85 192 60 175 56 140 C52 105 70 70 110 70Z" fill="url(#b' + id + ')" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>';
    o += '<ellipse cx="92" cy="96" rx="16" ry="8" fill="#fff" opacity=".25" transform="rotate(-25 92 96)"/>';
    if (n <= 1) o += '<path d="M110 70 C108 56 100 48 88 46 C92 58 98 66 110 70Z" fill="' + G + '"/><path d="M110 70 C114 58 124 52 134 52 C130 62 122 68 110 70Z" fill="#7dffb0"/>';
    if (n >= 1) { o += '<path d="' + helix(54, 9, 84, 184, 2.5, 0) + '" fill="none" stroke="' + G + '" stroke-width="3" stroke-linecap="round"/><path d="' + helix(54, 9, 84, 184, 2.5, 3.14) + '" fill="none" stroke="' + V + '" stroke-width="3" stroke-linecap="round"/><path d="' + helix(166, 9, 84, 184, 2.5, 3.14) + '" fill="none" stroke="' + G + '" stroke-width="3" stroke-linecap="round"/><path d="' + helix(166, 9, 84, 184, 2.5, 0) + '" fill="none" stroke="' + V + '" stroke-width="3" stroke-linecap="round"/>'; }
    if (n >= 3) o += '<polygon points="96,78 102,52 110,74 118,52 124,78" fill="url(#k' + id + ')" stroke="#d6ffe8" stroke-opacity=".6"/>';
    // eyes and mouth
    if (n <= 1) o += '<circle cx="90" cy="128" r="10" fill="#fff"/><circle cx="130" cy="128" r="10" fill="#fff"/><circle cx="92" cy="130" r="5" fill="' + (n ? G : '#1a1033') + '"/><circle cx="128" cy="130" r="5" fill="' + (n ? G : '#1a1033') + '"/><path d="M98 154 Q110 164 122 154" fill="none" stroke="#1a1033" stroke-width="3" stroke-linecap="round"/>';
    else if (n === 2) o += '<rect x="76" y="116" width="68" height="18" rx="9" fill="#05030c" stroke="' + G + '" stroke-width="2"/><rect x="84" y="123" width="52" height="4" rx="2" fill="' + G + '"/><path d="M96 156 Q110 166 124 156" fill="none" stroke="#05030c" stroke-width="3" stroke-linecap="round"/>';
    else o += '<polygon points="76,122 102,128 100,138 78,134" fill="' + (n === 4 ? '#e8fff0' : G) + '"/><polygon points="144,122 118,128 120,138 142,134" fill="' + (n === 4 ? '#e8fff0' : G) + '"/><path d="M92 154 Q110 164 128 154 L124 160 Q110 168 96 160Z" fill="#05030c"/><polygon points="98,156 102,166 106,157" fill="#fff"/><polygon points="122,156 118,166 114,157" fill="#fff"/>';
    if (n >= 4) o += '<polygon points="84,76 88,54 98,66 110,46 122,66 132,54 136,76" fill="' + GOLD + '" stroke="#fff3c4"/><rect x="84" y="74" width="52" height="6" fill="#e0a92a"/><circle cx="110" cy="62" r="3" fill="#ff5d8f"/><circle cx="94" cy="68" r="2.4" fill="' + G + '"/><circle cx="126" cy="68" r="2.4" fill="' + V + '"/>';
    return o + '</g></svg>';
  }
  var PATHS = [], curPath = null, cur = 0;
  function money(p, n) { if (p.unit === 'SOL') return n + ' SOL'; return n >= 1e6 ? '$' + (n / 1e6) + 'M' : n >= 1e3 ? '$' + (n / 1e3) + 'K' : '$' + n; }
  function fromPath(p) {
    return p.stages.map(function (st, i) {
      var nx = p.stages[i + 1], b = st.branch ? ' Branch: ' + st.branch.options.map(function (o) { return o.name; }).join(' or ') + '.' : '';
      return { name: st.name, n: st.threshold, cap: i === 0 ? 'Launch' : money(p, st.threshold), range: i === 0 ? '0 - ' + money(p, nx.threshold) + ' MC' : (nx ? money(p, st.threshold) + ' - ' + money(p, nx.threshold) : money(p, st.threshold) + '+') + ' MC',
        tag: st.tagline, unlock: st.unlock.title, desc: st.unlock.desc + b, form: Math.round(i * 4 / Math.max(1, p.stages.length - 1)) };
    });
  }
  function apply() {
    var p = curPath, cap = p ? p.sampleCap : SAMPLE_CAP, last = STAGES.length - 1;
    cur = 0; STAGES.forEach(function (st, i) { if (cap >= st.n) cur = i; });
    var nx = Math.min(cur + 1, last), lo = STAGES[cur].n, pct = cur === last ? 100 : Math.round((cap - lo) / (STAGES[nx].n - lo) * 100);
    $('hero').innerHTML = creature(STAGES[cur].form == null ? cur : STAGES[cur].form);
    $('gen').textContent = 'Stage ' + (cur + 1) + ' / ' + STAGES.length; $('prev').textContent = cur === 0 ? '0' : STAGES[cur].cap; $('nextcap').textContent = STAGES[nx].cap; $('capnow').textContent = p ? money(p, cap) : '$142K';
    $('pct').textContent = pct + '%'; $('nextgene').textContent = STAGES[nx].name + ': ' + STAGES[nx].unlock;
    $('fill').style.width = '0'; requestAnimationFrame(function () { $('fill').style.width = pct + '%'; });
    if (picked > last) picked = Math.min(cur, last); render();
  }
  function renderPaths() {
    var box = $('paths'); box.textContent = '';
    PATHS.forEach(function (p) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'pill2'; b.setAttribute('aria-pressed', p === curPath ? 'true' : 'false'); b.textContent = p.name + (p.network === 'devnet' ? ' (devnet)' : '');
      b.onclick = function () { curPath = p; STAGES = fromPath(p); picked = Math.min(picked, STAGES.length - 1); $('psum').textContent = p.summary; renderPaths(); apply(); }; box.appendChild(b);
    });
  }
  function render() {
    var box = $('stages'); box.textContent = ''; box.style.gridTemplateColumns = window.innerWidth > 1000 ? 'repeat(' + STAGES.length + ',minmax(0,1fr))' : '';
    STAGES.forEach(function (st, i) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'stage' + (i <= cur ? '' : ' dormant'); b.setAttribute('aria-pressed', i === picked ? 'true' : 'false');
      b.innerHTML = creature(st.form == null ? i : st.form) + '<div class="slab"><b></b><em></em><span></span></div>';
      b.querySelector('b').textContent = 'Stage ' + (i + 1) + ': ' + st.name; b.querySelector('em').textContent = st.range; b.querySelector('span').textContent = st.tag;
      b.onclick = function () { picked = i; render(); }; box.appendChild(b);
    });
    var s = STAGES[picked]; $('dno').textContent = 'Stage ' + (picked + 1) + ' - ' + (picked <= cur ? 'expressed' : 'dormant') + (s.n ? ' - reached at ' + s.cap : ' - at launch'); $('dtitle').textContent = s.unlock; $('ddesc').textContent = s.desc;
  }
  apply();
  fetch('/paths/index.json').then(function (r) { return r.json(); }).then(function (ix) {
    return Promise.all(ix.paths.map(function (id) { return fetch('/paths/' + id + '.json').then(function (r) { return r.json(); }); }));
  }).then(function (ps) { PATHS = ps; curPath = ps[0]; STAGES = fromPath(curPath); $('psum').textContent = curPath.summary; renderPaths(); apply(); }).catch(function () { $('paths').hidden = true; });
  // sidebar: highlight the section in view
  (function () {
    var links = {}, ids = ['top', 'coins-sec', 'launch', 'how', 'works', 'rules', 'mvp'];
    Array.prototype.forEach.call(document.querySelectorAll('.menu a'), function (a) { links[a.getAttribute('data-s')] = a; });
    function mark(id) { ids.forEach(function (k) { if (links[k]) { links[k].classList.toggle('on', k === id); if (k === id) links[k].setAttribute('aria-current', 'true'); else links[k].removeAttribute('aria-current'); } }); }
    mark(({ home: 'top', launch: 'launch', how: 'how' })[(document.querySelector('.main') || {}).dataset && document.querySelector('.main').dataset.page] || 'top'); if (!window.IntersectionObserver) return;
    var vis = {}; var io = new IntersectionObserver(function (es) { es.forEach(function (e) { vis[e.target.id] = e.isIntersecting ? e.boundingClientRect.top : null; }); var best = null; ids.forEach(function (k) { if (vis[k] != null && (best === null || vis[k] < vis[best])) best = k; }); if (best) mark(best); }, { rootMargin: '-30% 0px -55% 0px' });
    ids.forEach(function (k) { var el = document.getElementById(k); if (el) io.observe(el); });
  })();
})();
