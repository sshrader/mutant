(function () {
  'use strict';
  // Sample data only: an illustrative token, not a real one. Thresholds are examples, not promises of price appreciation.
  var GENES = [
    { cap: '$25K', n: 25000, title: 'Community event', unlock: 'First community event', desc: 'An on-chain event marker opens and shows on the tracker, giving holders the first shared moment.', c: ['#ff5d8f', '#ffc857'] },
    { cap: '$100K', n: 100000, title: 'New identity', unlock: 'New visual identity', desc: 'The token image and name card switch to the version committed at launch.', c: ['#4de1a0', '#5aa9ff'] },
    { cap: '$250K', n: 250000, title: 'Rewards', unlock: 'Reward mechanism', desc: 'A reward pool opens for holders, funded by a share of fees set at launch.', c: ['#ffc857', '#ff5d8f'] },
    { cap: '$500K', n: 500000, title: 'Governance', unlock: 'Governance module', desc: 'Holders can vote on a limited set of options that were fixed when the token launched.', c: ['#5aa9ff', '#4de1a0'] },
    { cap: '$1M', n: 1000000, title: 'Ecosystem', unlock: 'New ecosystem feature', desc: 'A final gene switches on, chosen and locked at launch like the rest.', c: ['#ff5d8f', '#4de1a0'] }
  ];
  var SAMPLE_CAP = 142000, picked = 1;
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  var cur = 0; GENES.forEach(function (g, i) { if (SAMPLE_CAP >= g.n) cur = i + 1; });
  var next = Math.min(cur, GENES.length - 1), lo = cur > 0 ? GENES[cur - 1].n : 0, pct = Math.round((SAMPLE_CAP - lo) / (GENES[next].n - lo) * 100);
  $('gen').textContent = 'Gen ' + cur + ' / 5'; $('prev').textContent = cur > 0 ? GENES[cur - 1].cap : '$0'; $('nextcap').textContent = GENES[next].cap;
  $('pct').textContent = pct + '%'; $('nextgene').textContent = GENES[next].unlock;
  requestAnimationFrame(function () { $('fill').style.width = pct + '%'; });
  function render() {
    var box = $('genes'); box.textContent = '';
    GENES.forEach(function (g, i) {
      var b = el('button', 'gene' + (i < cur ? '' : ' dormant')); b.type = 'button'; b.setAttribute('aria-pressed', i === picked ? 'true' : 'false');
      var p = el('div', 'pair'), a = el('b'), l = el('s'), z = el('b'); a.style.background = g.c[0]; z.style.background = g.c[1]; l.style.background = 'linear-gradient(90deg,' + g.c[0] + ',' + g.c[1] + ')'; p.append(a, l, z);
      b.append(p, el('div', 'mono', g.cap + ' - ' + (i < cur ? 'expressed' : 'dormant')), el('strong', '', g.title));
      b.onclick = function () { picked = i; render(); };
      box.appendChild(b);
    });
    var g = GENES[picked]; $('dno').textContent = 'Gene ' + (picked + 1) + ' - expressed at ' + g.cap; $('dtitle').textContent = g.unlock; $('ddesc').textContent = g.desc;
  }
  render();
})();
