// A coin's genome: computed from its mint address, so it is stable and anyone can recompute it. Not random, and not stored.
// Works in the browser (window.MutantGenome) and in Node (require). The creature drawing is shared by the site and the evolving coin image.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.MutantGenome = factory(); })(typeof window !== 'undefined' ? window : this, function () {
  // FNV-1a over the text, then a small seeded generator (mulberry32). Same input, same genome, in any browser or in Node.
  function seedOf(text) { var h = 2166136261; for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { var a = seed; return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  var HUES = ['Ember', 'Solar', 'Verdant', 'Teal', 'Azure', 'Violet', 'Magenta', 'Rose'];
  var SPECIES = ['Crown virus', 'Phage', 'Bacillus', 'Spirillum', 'Amoeba'], SURFACE = ['Smooth', 'Dotted', 'Ringed', 'Banded'], TIPS = ['Ball', 'Diamond', 'Fork'], CORES = ['Single', 'Twin', 'Triple'];

  // The genome picks a species and its variations. It does not change; the coin's form (0 to 4) decides how developed that species looks.
  function genomeFromMint(mint, opts) {
    var seed = seedOf('mutant:' + String(mint)), r = rng(seed), hue = Math.floor(r() * 360), shift = 110 + Math.floor(r() * 130);
    var g = { species: Math.floor(r() * 5), hue: hue, accent: (hue + shift) % 360, drift: 5 + Math.floor(r() * 14), spikes: 10 + Math.floor(r() * 9), tip: Math.floor(r() * 3), surface: Math.floor(r() * 4), cores: 1 + Math.floor(r() * 3), rot: Math.floor(r() * 25) - 12, p1: r() * 6.28, p2: r() * 6.28, p3: r() * 6.28, strain: seed.toString(16).toUpperCase().padStart(8, '0').slice(0, 4) };
    var feat = [['Spikes', g.spikes + ' ' + TIPS[g.tip].toLowerCase() + ' tips'], ['Legs', '6 legs'], ['Flagella', 'up to 4'], ['Coil', 'tufted ends'], ['Reach', 'pseudopods']][g.species];
    g.traits = [['Species', SPECIES[g.species]], ['Color', HUES[Math.floor(hue / 45) % 8]], ['Core', CORES[g.cores - 1]], ['Surface', SURFACE[g.surface]], feat, ['Strain', 'MUT-' + g.strain]];
    // The founder coin has its own species, Patient Zero. No mint address can map to it: it is only drawn when the server says this is the founder.
    if (opts && opts.founder) {
      g.species = 5; g.founder = true; g.rot = 0; g.cores = 3; g.surface = 0; g.strain = '0000';
      g.traits = [['Edition', 'Founder, 1 of 1'], ['Species', 'Patient Zero'], ['Color', 'Prismatic'], ['Core', 'Origin'], ['Surface', 'Gilded'], ['Crown', '7 gold spikes'], ['Strain', 'MUT-0000']];
    }
    return g;
  }
  // Which of the five drawn forms a stage uses, whatever the number of stages on the path.
  function formFor(stage, stages) { return stages <= 1 ? 0 : Math.round(stage * 4 / (stages - 1)); }

  var GOLD = '#ffd35a', uid = 0;
  var f1 = function (x) { return (Math.round(x * 10) / 10); };
  function pt(cx, cy, r, a) { return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }
  function helix(cx, amp, y0, y1, turns, ph) { var p = []; for (var i = 0; i <= 28; i++) { var t = i / 28; p.push((i ? 'L' : 'M') + f1(cx + amp * Math.sin(ph + t * turns * 2 * Math.PI)) + ' ' + f1(y0 + (y1 - y0) * t)); } return p.join(''); }
  function wave(x0, y0, dx, dy, amp, waves, ph) { var p = []; for (var i = 0; i <= 24; i++) { var t = i / 24, nx = -dy, ny = dx, l = Math.sqrt(nx * nx + ny * ny) || 1, o = amp * Math.sin(ph + t * waves * 2 * Math.PI) * t; p.push((i ? 'L' : 'M') + f1(x0 + dx * t + nx / l * o) + ' ' + f1(y0 + dy * t + ny / l * o)); } return p.join(''); }

  // opts: { bg: true } adds a dark square behind it (for wallets and explorers); { size } sets width and height.
  function creatureSvg(g, form, opts) {
    opts = opts || {}; var n = Math.max(0, Math.min(4, form | 0)), id = 'g' + (uid++);
    var h = (g.hue + n * g.drift) % 360, A = 'hsl(' + g.accent + ',100%,62%)', B = 'hsl(' + ((g.accent + 70) % 360) + ',95%,66%)', TIP = n >= 4 ? GOLD : A;
    var P0 = 'hsl(' + h + ',90%,' + (78 - n * 3) + '%)', P1 = 'hsl(' + h + ',70%,' + (34 - n * 2) + '%)', MEM = 'hsl(' + h + ',85%,' + (70 - n * 2) + '%)';
    var o = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-26 0 272 240"' + (opts.size ? ' width="' + opts.size + '" height="' + opts.size + '"' : '') + ' role="img" aria-label="Creature, form ' + (n + 1) + ' of 5" data-species="' + SPECIES[g.species] + '">';
    o += '<defs><radialGradient id="b' + id + '" cx="40%" cy="32%" r="78%"><stop offset="0" stop-color="' + P0 + '"/><stop offset="1" stop-color="' + P1 + '"/></radialGradient>' +
      '<radialGradient id="n' + id + '" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="' + A + '"/><stop offset="1" stop-color="' + B + '"/></radialGradient>' +
      '<radialGradient id="a' + id + '" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="' + A + '" stop-opacity=".38"/><stop offset="1" stop-color="' + A + '" stop-opacity="0"/></radialGradient></defs>';
    if (opts.bg) o += '<rect x="-26" y="0" width="272" height="240" fill="#05040b"/>';
    o += '<ellipse cx="110" cy="216" rx="90" ry="16" fill="#0a0716" stroke="#2a1f4d"/><ellipse cx="110" cy="208" rx="72" ry="12" fill="#120b26" stroke="' + (n ? A : '#3b3560') + '" stroke-width="2"/><ellipse cx="110" cy="206" rx="54" ry="8" fill="none" stroke="' + B + '" opacity=".7"/>';
    if (n >= 3) o += '<circle cx="110" cy="128" r="' + (92 + (n - 3) * 6) + '" fill="url(#a' + id + ')"/>';
    if (n >= 4) o += '<ellipse cx="110" cy="128" rx="104" ry="28" fill="none" stroke="' + GOLD + '" stroke-width="1.6" stroke-dasharray="6 5" opacity=".85" transform="rotate(-18 110 128)"/>';
    // the nucleus: one to three glowing cores
    function nucleus(cx, cy, r) {
      var spots = g.cores === 1 ? [[0, 0, 1]] : g.cores === 2 ? [[-0.5, 0.1, 0.72], [0.5, -0.1, 0.62]] : [[0, -0.52, 0.62], [-0.55, 0.4, 0.58], [0.55, 0.4, 0.58]], t = '';
      spots.forEach(function (s) { t += '<circle cx="' + f1(cx + s[0] * r) + '" cy="' + f1(cy + s[1] * r) + '" r="' + f1(r * s[2]) + '" fill="url(#n' + id + ')" stroke="#fff" stroke-opacity=".5"/>'; });
      return t;
    }
    // membrane surface pattern inside a circle of radius R at (cx, cy)
    function surface(cx, cy, R) {
      var t = '';
      if (g.surface === 1) for (var i = 0; i < 14; i++) { var p = pt(cx, cy, R * (0.55 + (i % 3) * 0.14), g.p1 + i * 2.4); t += '<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="' + (2 + (i % 2)) + '" fill="' + A + '" opacity=".5"/>'; }
      else if (g.surface === 2) t += '<circle cx="' + cx + '" cy="' + cy + '" r="' + f1(R * 0.78) + '" fill="none" stroke="' + A + '" stroke-opacity=".5" stroke-width="2"/><circle cx="' + cx + '" cy="' + cy + '" r="' + f1(R * 0.58) + '" fill="none" stroke="' + B + '" stroke-opacity=".4" stroke-width="1.6" stroke-dasharray="3 4"/>';
      else if (g.surface === 3) for (var k = -2; k <= 2; k++) t += '<path d="M' + f1(cx - R * 0.8) + ' ' + f1(cy + k * R * 0.28) + ' Q' + cx + ' ' + f1(cy + k * R * 0.28 + 9) + ' ' + f1(cx + R * 0.8) + ' ' + f1(cy + k * R * 0.28) + '" fill="none" stroke="' + A + '" stroke-opacity=".38" stroke-width="2.4"/>';
      return t;
    }
    o += '<g transform="rotate(' + g.rot + ' 110 128)">';
    var sp = g.species;
    if (sp === 5) { // Patient Zero: a gold and prismatic orb inside a double helix, with a crown, a halo and orbiting satellites. Founder only.
      var fx = 110, fy = 124, amp = 34 + n * 7, R5 = 32 + n * 3.5, ph = g.p1, SIL = '#fff3c4', VIO = '#a78bfa', CY = '#7df0dc';
      o += '<defs><radialGradient id="o' + id + '" cx="38%" cy="32%" r="80%"><stop offset="0" stop-color="#fff"/><stop offset=".38" stop-color="' + GOLD + '"/><stop offset="1" stop-color="#7c3aed"><animate attributeName="stop-color" values="#7c3aed;#0ea5a5;#db2777;#7c3aed" dur="9s" repeatCount="indefinite"/></stop></radialGradient></defs>';
      if (n >= 1) for (var rI = 0; rI <= 14; rI++) { var tt = rI / 14, yy = 34 + 172 * tt, xa = fx + amp * Math.sin(ph + tt * 2.5 * 2 * Math.PI); if (Math.abs(xa - fx) > 8) o += '<line x1="' + f1(xa) + '" y1="' + f1(yy) + '" x2="' + f1(2 * fx - xa) + '" y2="' + f1(yy) + '" stroke="' + SIL + '" stroke-opacity=".38" stroke-width="1.6"/>'; }
      o += '<path d="' + helix(fx, amp, 34, 206, 2.5, ph) + '" fill="none" stroke="' + VIO + '" stroke-width="3.4" stroke-linecap="round" opacity=".95"/><path d="' + helix(fx, amp, 34, 206, 2.5, ph + Math.PI) + '" fill="none" stroke="' + GOLD + '" stroke-width="3.4" stroke-linecap="round"/>';
      if (n >= 3) o += '<circle cx="' + fx + '" cy="' + fy + '" r="80" fill="none" stroke="' + GOLD + '" stroke-opacity=".5" stroke-width="1.4" stroke-dasharray="5 6"/>';
      if (n >= 2) { var CL = 14 + (n - 2) * 7; for (var cI = 0; cI < 7; cI++) { var ca = (-150 + cI * 20) * Math.PI / 180, cl = CL + (cI === 3 ? 9 : cI % 2 ? 0 : 3), c0 = pt(fx, fy, R5 - 1, ca), c1 = pt(fx, fy, R5 + cl, ca); o += '<line x1="' + f1(c0[0]) + '" y1="' + f1(c0[1]) + '" x2="' + f1(c1[0]) + '" y2="' + f1(c1[1]) + '" stroke="' + GOLD + '" stroke-width="3.2" stroke-linecap="round"/><circle cx="' + f1(c1[0]) + '" cy="' + f1(c1[1]) + '" r="' + (cI === 3 ? 4.4 : 3.2) + '" fill="' + SIL + '" stroke="' + GOLD + '"/>'; } }
      o += '<circle cx="' + fx + '" cy="' + fy + '" r="' + R5 + '" fill="url(#o' + id + ')" stroke="' + SIL + '" stroke-width="2.2"><animate attributeName="r" values="' + R5 + ';' + (R5 + 1.8) + ';' + R5 + '" dur="3.2s" repeatCount="indefinite"/></circle>';
      o += '<circle cx="' + fx + '" cy="' + fy + '" r="' + f1(R5 * 0.62) + '" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.4"/>';
      [[0, -0.34], [-0.32, 0.22], [0.32, 0.22]].forEach(function (c) { o += '<circle cx="' + f1(fx + c[0] * R5) + '" cy="' + f1(fy + c[1] * R5) + '" r="' + f1(R5 * 0.2) + '" fill="#fff" fill-opacity=".92"/>'; });
      if (n >= 3) { var sats = n >= 4 ? 3 : 2; o += '<g><animateTransform attributeName="transform" type="rotate" from="0 ' + fx + ' ' + fy + '" to="360 ' + fx + ' ' + fy + '" dur="14s" repeatCount="indefinite"/>'; for (var sI = 0; sI < sats; sI++) { var sp2 = pt(fx, fy, 80, sI * 2 * Math.PI / sats - 1); o += '<circle cx="' + f1(sp2[0]) + '" cy="' + f1(sp2[1]) + '" r="' + (n >= 4 ? 5.2 : 4.4) + '" fill="' + [CY, VIO, GOLD][sI] + '" stroke="#fff" stroke-opacity=".7"/>'; } o += '</g>'; }
      if (n >= 4) [[44, 52], [182, 44], [190, 176], [38, 168]].forEach(function (c, i) { o += '<path d="M' + c[0] + ' ' + (c[1] - 7) + ' L' + (c[0] + 2) + ' ' + (c[1] - 2) + ' L' + (c[0] + 7) + ' ' + c[1] + ' L' + (c[0] + 2) + ' ' + (c[1] + 2) + ' L' + c[0] + ' ' + (c[1] + 7) + ' L' + (c[0] - 2) + ' ' + (c[1] + 2) + ' L' + (c[0] - 7) + ' ' + c[1] + ' L' + (c[0] - 2) + ' ' + (c[1] - 2) + ' Z" fill="' + SIL + '"><animate attributeName="opacity" values="1;.2;1" dur="' + (2.2 + i * 0.7) + 's" repeatCount="indefinite"/></path>'; });
    } else if (sp === 0) { // Crown virus: a sphere that grows a crown of spikes
      var R = 46 + n * 2, k = g.spikes, cx = 110, cy = 128, L = [5, 13, 19, 23, 27][n], ring = function (cnt, off, len, col, w) {
        var t = '';
        for (var i = 0; i < cnt; i++) {
          var a = off + i * 2 * Math.PI / cnt, p0 = pt(cx, cy, R - 2, a), p1 = pt(cx, cy, R + len, a), q = pt(cx, cy, R + len + 3, a);
          t += '<line x1="' + f1(p0[0]) + '" y1="' + f1(p0[1]) + '" x2="' + f1(p1[0]) + '" y2="' + f1(p1[1]) + '" stroke="' + col + '" stroke-width="' + w + '" stroke-linecap="round"/>';
          if (len < 8) continue;
          if (g.tip === 0) t += '<circle cx="' + f1(q[0]) + '" cy="' + f1(q[1]) + '" r="4.4" fill="' + TIP + '"/>';
          else if (g.tip === 1) { var d1 = pt(q[0], q[1], 7, a), d2 = pt(q[0], q[1], 3.6, a + 1.57), d3 = pt(q[0], q[1], 3.6, a - 1.57), d4 = pt(q[0], q[1], 3.5, a + 3.14); t += '<polygon points="' + [d1, d2, d4, d3].map(function (z) { return f1(z[0]) + ',' + f1(z[1]); }).join(' ') + '" fill="' + TIP + '"/>'; }
          else { var f2 = pt(q[0], q[1], 8, a + 0.55), f3 = pt(q[0], q[1], 8, a - 0.55); t += '<path d="M' + f1(p1[0]) + ' ' + f1(p1[1]) + ' L' + f1(f2[0]) + ' ' + f1(f2[1]) + ' M' + f1(p1[0]) + ' ' + f1(p1[1]) + ' L' + f1(f3[0]) + ' ' + f1(f3[1]) + '" stroke="' + TIP + '" stroke-width="2.4" stroke-linecap="round" fill="none"/>'; }
        }
        return t;
      };
      if (n >= 3) o += ring(k, Math.PI / k, L * 0.55, B, 2.2);
      o += ring(k, 0, L, A, 3);
      o += '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="url(#b' + id + ')" stroke="' + MEM + '" stroke-width="2"/>' + surface(cx, cy, R);
      if (n >= 2) o += '<path d="' + helix(cx, 9, cy - R * 0.62, cy + R * 0.62, 2, g.p1) + '" fill="none" stroke="' + B + '" stroke-width="2.4" stroke-linecap="round" opacity=".9"/>';
      o += nucleus(cx, cy, 11 + n * 2.5);
    } else if (sp === 1) { // Phage: a head on a legged tail
      var hr = 31 + n * 2, hx = 110, hy = 80, verts = [];
      for (var i = 0; i < 6; i++) verts.push(pt(hx, hy, hr, -Math.PI / 2 + i * Math.PI / 3));
      var tl = 128 + n * 2, legs = n === 0 ? 0 : n === 1 ? 4 : 6;
      o += '<rect x="103" y="' + (hy + hr - 4) + '" width="14" height="' + f1(tl + 22 - hy - hr) + '" rx="3" fill="url(#b' + id + ')" stroke="' + MEM + '" stroke-width="1.6"/>';
      for (var j = 0; j < 7; j++) o += '<line x1="103" y1="' + f1(hy + hr + 4 + j * (tl - hy - hr) / 6.5) + '" x2="117" y2="' + f1(hy + hr + 4 + j * (tl - hy - hr) / 6.5) + '" stroke="' + A + '" stroke-opacity=".55" stroke-width="1.6"/>';
      var by = tl + 18; o += '<polygon points="' + [[88, by], [132, by], [126, by + 9], [94, by + 9]].map(function (z) { return z.join(','); }).join(' ') + '" fill="' + P1 + '" stroke="' + (n >= 4 ? GOLD : MEM) + '" stroke-width="1.8"/>';
      for (var l = 0; l < legs; l++) { var sd = l % 2 ? 1 : -1, row = Math.floor(l / 2), sx = 110 + sd * (12 + row * 7), ex = 110 + sd * (46 + row * 11 + n * 2); o += '<path d="M' + sx + ' ' + (by + 8) + ' L' + f1(110 + sd * (30 + row * 9)) + ' ' + (by + 20 + row * 3) + ' L' + ex + ' 205" fill="none" stroke="' + A + '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'; }
      if (n >= 3) for (var m = 0; m < 5; m++) o += '<line x1="' + (100 + m * 5) + '" y1="' + (by + 8) + '" x2="' + (82 + m * 12) + '" y2="204" stroke="' + B + '" stroke-opacity=".7" stroke-width="1.2"/>';
      o += '<polygon points="' + verts.map(function (z) { return f1(z[0]) + ',' + f1(z[1]); }).join(' ') + '" fill="url(#b' + id + ')" stroke="' + MEM + '" stroke-width="2.2" stroke-linejoin="round"/>';
      for (var q = 0; q < 6; q += 1) o += '<line x1="' + hx + '" y1="' + hy + '" x2="' + f1(verts[q][0]) + '" y2="' + f1(verts[q][1]) + '" stroke="' + A + '" stroke-opacity="' + (q % 2 ? 0.45 : 0.18) + '" stroke-width="1.4"/>';
      o += surface(hx, hy, hr * 0.9);
      if (n >= 2) o += '<path d="' + helix(hx, 8, hy - hr * 0.6, hy + hr * 0.62, 2.2, g.p2) + '" fill="none" stroke="' + B + '" stroke-width="2.4" stroke-linecap="round"/>';
      o += nucleus(hx, hy + 2, 9 + n * 1.8);
      if (n >= 4) o += '<rect x="99" y="' + (hy + hr - 6) + '" width="22" height="6" rx="2" fill="' + GOLD + '" stroke="#fff3c4"/>';
    } else if (sp === 2) { // Bacillus: a rod with flagella and pili
      var bl = 104 + n * 4, bh = 50 + n * 1.5, bx = 110 - bl / 2, by2 = 128 - bh / 2;
      o += '<g transform="rotate(-16 110 128)">';
      for (var f = 0; f < Math.min(4, n + (n ? 0 : 0)); f++) o += '<path d="' + wave(bx + 6, 128 + (f - (Math.min(4, n) - 1) / 2) * 11, -62 - f * 6, (f - 1) * 6, 9, 2.2, g.p1 + f) + '" fill="none" stroke="' + (f % 2 ? B : A) + '" stroke-width="2.6" stroke-linecap="round"/>';
      if (n >= 2) for (var pI = 0; pI < 16; pI++) { var t = (pI + 0.5) / 16, px = bx + 8 + t * (bl - 16), top = pI % 2 ? 1 : -1; o += '<line x1="' + f1(px) + '" y1="' + f1(128 + top * bh / 2) + '" x2="' + f1(px) + '" y2="' + f1(128 + top * (bh / 2 + 7 + (pI % 3) * 2)) + '" stroke="' + A + '" stroke-opacity=".7" stroke-width="1.6" stroke-linecap="round"/>'; }
      o += '<rect x="' + f1(bx) + '" y="' + f1(by2) + '" width="' + bl + '" height="' + f1(bh) + '" rx="' + f1(bh / 2) + '" fill="url(#b' + id + ')" stroke="' + MEM + '" stroke-width="2.2"/>';
      o += surface(110, 128, bh * 0.9);
      if (n >= 1) o += '<path d="M78 128 C82 112 96 112 100 126 C104 140 118 140 122 124 C126 110 140 114 142 128" fill="none" stroke="' + B + '" stroke-width="2.6" stroke-linecap="round" opacity=".9"/>';
      if (n >= 3) o += '<line x1="110" y1="' + f1(by2 + 3) + '" x2="110" y2="' + f1(by2 + bh - 3) + '" stroke="' + A + '" stroke-width="2.4" stroke-dasharray="3 3"/>';
      o += nucleus(110, 128, 9 + n * 1.6) + '</g>';
    } else if (sp === 3) { // Spirillum: a coiled body with tufted ends
      var turns = 1.6 + n * 0.6, x0 = 24, x1 = 196, pts = [], amp = 24 + n * 2;
      for (var s2 = 0; s2 <= 60; s2++) { var u = s2 / 60; pts.push([x0 + (x1 - x0) * u, 128 + amp * Math.sin(g.p3 + u * turns * 2 * Math.PI)]); }
      var d = pts.map(function (z, i) { return (i ? 'L' : 'M') + f1(z[0]) + ' ' + f1(z[1]); }).join('');
      var tuft = function (px, py, dir) { var t = ''; for (var c = 0; c < n + 1 && c < 5; c++) { var a = (dir > 0 ? 0 : Math.PI) + (c - (Math.min(n, 4)) / 2) * 0.32; var e = pt(px, py, 20 + n * 3, a); t += '<path d="M' + f1(px) + ' ' + f1(py) + ' Q' + f1((px + e[0]) / 2) + ' ' + f1((py + e[1]) / 2 - 8) + ' ' + f1(e[0]) + ' ' + f1(e[1]) + '" fill="none" stroke="' + (c % 2 ? B : A) + '" stroke-width="2.2" stroke-linecap="round"/>'; } return t; };
      if (n >= 1) o += tuft(pts[0][0], pts[0][1], -1) + tuft(pts[60][0], pts[60][1], 1);
      o += '<path d="' + d + '" fill="none" stroke="' + P1 + '" stroke-width="' + (22 + n * 1.5) + '" stroke-linecap="round" stroke-linejoin="round"/><path d="' + d + '" fill="none" stroke="' + MEM + '" stroke-width="' + (17 + n * 1.5) + '" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/><path d="' + d + '" fill="none" stroke="' + P0 + '" stroke-width="' + (9 + n) + '" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>';
      o += '<path d="' + d + '" fill="none" stroke="' + A + '" stroke-width="2.4" stroke-dasharray="2 ' + (g.surface === 0 ? 14 : 7 + g.surface * 2) + '" stroke-linecap="round"/>';
      if (n >= 2) for (var cI = 0; cI < g.cores + n - 1; cI++) { var pp = pts[Math.round(14 + cI * (32 / Math.max(1, g.cores + n - 1)))]; o += '<circle cx="' + f1(pp[0]) + '" cy="' + f1(pp[1]) + '" r="' + (6 + n) + '" fill="url(#n' + id + ')" stroke="#fff" stroke-opacity=".5"/>'; }
      else { var pm = pts[30]; o += '<circle cx="' + f1(pm[0]) + '" cy="' + f1(pm[1]) + '" r="7" fill="url(#n' + id + ')"/>'; }
    } else { // Amoeba: a soft membrane that reaches out
      var cx2 = 110, cy2 = 130, R2 = 44 + n * 2, pods = n + 2, ps = [];
      for (var z = 0; z < 72; z++) { var a2 = z / 72 * 2 * Math.PI, r2 = R2 * (1 + 0.07 * Math.sin(3 * a2 + g.p1) + 0.05 * Math.sin(5 * a2 + g.p2)); for (var pdI = 0; pdI < pods; pdI++) { var pa = g.p3 + pdI * 2 * Math.PI / pods, da = Math.atan2(Math.sin(a2 - pa), Math.cos(a2 - pa)); r2 += (8 + n * 5) * Math.exp(-(da * da) / 0.05); } ps.push(pt(cx2, cy2, r2, a2)); }
      var dd = ps.map(function (z, i) { return (i ? 'L' : 'M') + f1(z[0]) + ' ' + f1(z[1]); }).join('') + 'Z';
      o += '<path d="' + dd + '" fill="url(#b' + id + ')" stroke="' + MEM + '" stroke-width="2.4" stroke-linejoin="round"/>' + surface(cx2, cy2, R2);
      for (var vI = 0; vI < 2 + n; vI++) { var vp = pt(cx2, cy2, R2 * 0.55, g.p2 + vI * 2.1), vr = 4 + (vI % 3) * 2; o += '<circle cx="' + f1(vp[0]) + '" cy="' + f1(vp[1]) + '" r="' + vr + '" fill="#fff" fill-opacity=".14" stroke="' + A + '" stroke-opacity=".5"/>'; }
      if (n >= 2) for (var oI = 0; oI < 8; oI++) { var op = pt(cx2, cy2, R2 * 0.3 + (oI % 3) * 6, g.p1 + oI * 0.8); o += '<circle cx="' + f1(op[0]) + '" cy="' + f1(op[1]) + '" r="2" fill="' + B + '"/>'; }
      o += nucleus(cx2, cy2, 12 + n * 2.5);
    }
    o += '</g>';
    if (n >= 4) o += '<g fill="' + GOLD + '"><circle cx="30" cy="40" r="2.4"/><circle cx="196" cy="52" r="2"/><circle cx="188" cy="190" r="2.4"/><circle cx="26" cy="176" r="2"/></g>';
    return o + '</svg>';
  }
  return { genomeFromMint: genomeFromMint, creatureSvg: creatureSvg, formFor: formFor };
});
