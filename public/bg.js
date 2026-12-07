(function () {
  'use strict';
  // Background: slow double helices; every few seconds one base pair mutates (flash, ring pulse, new pair).
  var cv = document.getElementById('bg'); if (!cv || !cv.getContext) return;
  var ctx = cv.getContext('2d'), still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var COL = ['#ff5d8f', '#ffc857', '#4de1a0', '#5aa9ff']; // A T G C
  var PAIRS = [[0, 1], [1, 0], [2, 3], [3, 2]], STEP = 30, W = 0, H = 0, helices = [], muts = [], nextMut = 1200, last = 0, raf = 0;
  function rgb(hex) { return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]; }
  var RGB = COL.map(rgb);
  function mix(a, b, t) { return 'rgb(' + [0, 1, 2].map(function (i) { return Math.round(RGB[a][i] + (RGB[b][i] - RGB[a][i]) * t); }).join(',') + ')'; }
  function setup() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var narrow = W < 700, n = Math.ceil(H / STEP) + 2;
    var cfg = narrow ? [{ x: 0.0, amp: 34, sp: 0.35, ph: 0 }, { x: 1.0, amp: 34, sp: -0.3, ph: 2 }]
                     : [{ x: 0.02, amp: 64, sp: 0.35, ph: 0 }, { x: 0.98, amp: 64, sp: -0.3, ph: 2 }, { x: 0.5, amp: 90, sp: 0.2, ph: 4, faint: true }];
    helices = cfg.map(function (c) {
      c.cx = c.x * W; c.wl = 520; c.pairs = []; for (var i = 0; i < n; i++) c.pairs.push(PAIRS[Math.floor(Math.random() * 4)].slice()); return c;
    });
    muts = [];
  }
  function startMutation(now) {
    var cand = helices.filter(function (h) { return !h.faint; }), h = cand[Math.floor(Math.random() * cand.length)], i = 1 + Math.floor(Math.random() * (h.pairs.length - 2));
    var old = h.pairs[i], to; do { to = PAIRS[Math.floor(Math.random() * 4)]; } while (to[0] === old[0] && to[1] === old[1]);
    muts.push({ h: h, i: i, from: old.slice(), to: to.slice(), t0: now, dur: 2600 });
  }
  function draw(now) {
    ctx.clearRect(0, 0, W, H);
    helices.forEach(function (h) {
      var base = h.faint ? 0.1 : 0.22, ph = h.ph + now / 1000 * h.sp, i, y, t, xa, xb, d, op;
      for (var s = 0; s < 2; s++) {
        ctx.beginPath();
        for (y = -10; y <= H + 10; y += 6) { t = y / h.wl * 6.2832 + ph; var x = h.cx + (s ? -1 : 1) * h.amp * Math.sin(t); if (y === -10) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
        ctx.strokeStyle = s ? 'rgba(167,139,250,' + (base + 0.12) + ')' : 'rgba(125,240,220,' + (base + 0.12) + ')'; ctx.lineWidth = h.faint ? 2 : 2.5; ctx.stroke();
      }
      for (i = 0; i < h.pairs.length; i++) {
        y = i * STEP; t = y / h.wl * 6.2832 + ph; xa = h.cx + h.amp * Math.sin(t); xb = h.cx - h.amp * Math.sin(t); d = Math.abs(Math.cos(t)); op = base * (0.45 + 0.55 * d);
        var m = null; muts.forEach(function (q) { if (q.h === h && q.i === i) m = q; });
        var c1 = h.pairs[i][0], c2 = h.pairs[i][1], k = 0, f1 = COL[c1], f2 = COL[c2], flash = 0;
        if (m) { k = (now - m.t0) / m.dur; flash = k < 0.25 ? k / 0.25 : Math.max(0, 1 - (k - 0.25) / 0.5); if (k > 0.3) { f1 = mix(m.from[0], m.to[0], Math.min(1, (k - 0.3) / 0.3)); f2 = mix(m.from[1], m.to[1], Math.min(1, (k - 0.3) / 0.3)); } else { f1 = COL[m.from[0]]; f2 = COL[m.from[1]]; } }
        var a = Math.min(1, op + flash * 0.7), xm = (xa + xb) / 2;
        ctx.globalAlpha = a; ctx.lineWidth = 2.4;
        ctx.strokeStyle = f1; ctx.beginPath(); ctx.moveTo(xa, y); ctx.lineTo(xm, y); ctx.stroke();
        ctx.strokeStyle = f2; ctx.beginPath(); ctx.moveTo(xm, y); ctx.lineTo(xb, y); ctx.stroke();
        var r = (h.faint ? 3 : 3.8) * (0.7 + 0.3 * d) + flash * 2.5;
        ctx.fillStyle = flash > 0.4 ? '#ffffff' : f1; ctx.beginPath(); ctx.arc(xa, y, r, 0, 6.2832); ctx.fill();
        ctx.fillStyle = flash > 0.4 ? '#ffffff' : f2; ctx.beginPath(); ctx.arc(xb, y, r, 0, 6.2832); ctx.fill();
        if (m && k < 0.9) { ctx.globalAlpha = Math.max(0, 0.55 * (1 - k)); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(xm, y, 8 + k * 70, 0, 6.2832); ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
    });
    muts = muts.filter(function (m) { if (now - m.t0 >= m.dur) { m.h.pairs[m.i] = m.to; return false; } return true; });
  }
  function frame(ts) {
    var now = ts; if (!last) last = ts; if (now - last > 200) last = now; // tab was hidden: don't jump
    if (now >= nextMut) { startMutation(now); nextMut = now + 2800 + Math.random() * 2600; }
    draw(now); last = now; raf = requestAnimationFrame(frame);
  }
  setup(); var rt; addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { setup(); if (still) draw(0); }, 150); });
  if (still) { draw(0); return; }
  document.addEventListener('visibilitychange', function () { if (document.hidden) cancelAnimationFrame(raf); else { last = 0; raf = requestAnimationFrame(frame); } });
  raf = requestAnimationFrame(frame);
})();
