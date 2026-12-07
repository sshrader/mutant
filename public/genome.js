// A coin's genome: computed from its mint address, so it is stable and anyone can recompute it. Not random, and not stored.
// Works in the browser (window.MutantGenome) and in Node (require). The creature drawing is shared by the site and the evolving coin image.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.MutantGenome = factory(); })(typeof window !== 'undefined' ? window : this, function () {
  // FNV-1a over the text, then a small seeded generator (mulberry32). Same input, same genome, in any browser or in Node.
  function seedOf(text) { var h = 2166136261; for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { var a = seed; return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  var HUES = ['Ember', 'Solar', 'Verdant', 'Teal', 'Azure', 'Violet', 'Magenta', 'Rose'], BODIES = ['Round', 'Tall', 'Wide'], MARKS = ['Clean', 'Spots', 'Stripes', 'Rings'], CRESTS = ['Leaf', 'Spike', 'Fin'];

  function genomeFromMint(mint) {
    var r = rng(seedOf('mutant:' + String(mint))), hue = Math.floor(r() * 360), shift = 120 + Math.floor(r() * 120), drift = 6 + Math.floor(r() * 18);
    var g = { hue: hue, accent: (hue + shift) % 360, drift: drift, body: Math.floor(r() * 3), eyes: 1 + Math.floor(r() * 3), marks: Math.floor(r() * 4), crest: Math.floor(r() * 3), glow: Math.floor(r() * 3) };
    g.traits = [['Color', HUES[Math.floor(hue / 45) % 8]], ['Body', BODIES[g.body]], ['Eyes', String(g.eyes)], ['Markings', MARKS[g.marks]], ['Crest', CRESTS[g.crest]]];
    return g;
  }
  // Which of the five drawn forms a stage uses, whatever the number of stages on the path.
  function formFor(stage, stages) { return stages <= 1 ? 0 : Math.round(stage * 4 / (stages - 1)); }

  var GOLD = '#ffd35a', uid = 0;
  function helix(cx, amp, y0, y1, turns, ph) { var p = []; for (var i = 0; i <= 28; i++) { var t = i / 28; p.push((i ? 'L' : 'M') + (cx + amp * Math.sin(ph + t * turns * 2 * Math.PI)).toFixed(1) + ' ' + (y0 + (y1 - y0) * t).toFixed(1)); } return p.join(''); }

  // opts: { bg: true } adds a dark square behind it (for wallets and explorers); { size } sets width and height.
  function creatureSvg(g, form, opts) {
    opts = opts || {}; var n = Math.max(0, Math.min(4, form | 0)), id = 'g' + (uid++);
    var h = (g.hue + n * g.drift) % 360, A = 'hsl(' + g.accent + ',100%,62%)', B = 'hsl(' + ((g.accent + 70) % 360) + ',95%,66%)';
    var P0 = 'hsl(' + h + ',95%,' + (84 - n * 4) + '%)', P1 = 'hsl(' + h + ',70%,' + (36 - n * 3) + '%)';
    var sx = [1, 0.9, 1.12][g.body], sy = [1, 1.1, 0.93][g.body];
    var o = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-26 0 272 240"' + (opts.size ? ' width="' + opts.size + '" height="' + opts.size + '"' : '') + ' role="img" aria-label="Creature, form ' + (n + 1) + ' of 5">';
    o += '<defs><radialGradient id="b' + id + '" cx="40%" cy="30%" r="80%"><stop offset="0" stop-color="' + P0 + '"/><stop offset="1" stop-color="' + P1 + '"/></radialGradient>' +
      '<linearGradient id="k' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + A + '"/><stop offset="1" stop-color="' + B + '"/></linearGradient></defs>';
    if (opts.bg) o += '<rect x="-26" y="0" width="272" height="240" fill="#05040b"/>';
    o += '<ellipse cx="110" cy="216" rx="90" ry="16" fill="#0a0716" stroke="#2a1f4d"/><ellipse cx="110" cy="208" rx="72" ry="12" fill="#120b26" stroke="' + (n ? A : '#3b3560') + '" stroke-width="2"/><ellipse cx="110" cy="206" rx="54" ry="8" fill="none" stroke="' + B + '" opacity=".7"/>';
    var s = [0.8, 0.9, 1, 1.05, 1.1][n];
    o += '<g transform="translate(110 200) scale(' + s + ') translate(-110 -200)">';
    if (n >= 4) { var w = '56,130 6,66 20,118 2,130 24,152 12,180 62,162'; o += '<polygon points="' + w + '" fill="url(#k' + id + ')" opacity=".55" stroke="' + B + '"/><g transform="translate(220 0) scale(-1 1)"><polygon points="' + w + '" fill="url(#k' + id + ')" opacity=".55" stroke="' + B + '"/></g><ellipse cx="110" cy="130" rx="100" ry="26" fill="none" stroke="' + GOLD + '" stroke-width="1.5" stroke-dasharray="6 5" opacity=".8" transform="rotate(-18 110 130)"/>'; }
    if (n >= 2) ['64,124 40,78 86,102', '156,124 180,78 134,102', '58,156 28,134 66,134', '162,156 192,134 154,134'].forEach(function (p) { o += '<polygon points="' + p + '" fill="url(#k' + id + ')" stroke="#d6ffe8" stroke-opacity=".7" stroke-width="1"/>'; });
    if (n >= 3) { var hn = 'M84 86 C70 62 60 52 50 30 C72 38 92 58 98 84Z'; o += '<path d="' + hn + '" fill="url(#k' + id + ')" stroke="#d6ffe8" stroke-opacity=".6"/><g transform="translate(220 0) scale(-1 1)"><path d="' + hn + '" fill="url(#k' + id + ')" stroke="#d6ffe8" stroke-opacity=".6"/></g>'; }
    // body, shaped by the genome
    o += '<g transform="translate(110 131) scale(' + sx + ' ' + sy + ') translate(-110 -131)"><path d="M110 70 C150 70 168 105 164 140 C160 175 135 192 110 192 C85 192 60 175 56 140 C52 105 70 70 110 70Z" fill="url(#b' + id + ')" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>';
    if (g.marks === 1) o += '<circle cx="80" cy="160" r="6" fill="' + A + '" opacity=".55"/><circle cx="138" cy="166" r="8" fill="' + B + '" opacity=".5"/><circle cx="116" cy="178" r="4.5" fill="' + A + '" opacity=".55"/><circle cx="150" cy="140" r="4" fill="' + B + '" opacity=".6"/>';
    else if (g.marks === 2) o += '<path d="M66 150 Q110 172 154 150" fill="none" stroke="' + A + '" stroke-width="3" opacity=".5"/><path d="M70 164 Q110 186 150 164" fill="none" stroke="' + B + '" stroke-width="3" opacity=".5"/><path d="M76 96 Q110 108 144 96" fill="none" stroke="' + A + '" stroke-width="2.5" opacity=".45"/>';
    else if (g.marks === 3) o += '<ellipse cx="110" cy="164" rx="34" ry="14" fill="none" stroke="' + A + '" stroke-width="2.5" opacity=".55"/><ellipse cx="110" cy="164" rx="20" ry="8" fill="none" stroke="' + B + '" stroke-width="2" opacity=".6"/>';
    o += '</g><ellipse cx="92" cy="96" rx="16" ry="8" fill="#fff" opacity=".25" transform="rotate(-25 92 96)"/>';
    if (n <= 1) { // young forms show the genome's crest
      if (g.crest === 0) o += '<path d="M110 70 C108 56 100 48 88 46 C92 58 98 66 110 70Z" fill="' + A + '"/><path d="M110 70 C114 58 124 52 134 52 C130 62 122 68 110 70Z" fill="' + B + '"/>';
      else if (g.crest === 1) o += '<polygon points="96,74 100,50 108,70 114,44 120,70 128,52 126,76" fill="' + A + '"/>';
      else o += '<path d="M110 70 C104 50 112 36 126 32 C124 48 122 60 118 72Z" fill="' + A + '"/><path d="M108 72 C98 56 96 44 88 38 C102 40 108 54 112 70Z" fill="' + B + '"/>';
    }
    if (n >= 1) o += '<path d="' + helix(54, 9, 84, 184, 2.5, 0) + '" fill="none" stroke="' + A + '" stroke-width="3" stroke-linecap="round"/><path d="' + helix(54, 9, 84, 184, 2.5, 3.14) + '" fill="none" stroke="' + B + '" stroke-width="3" stroke-linecap="round"/><path d="' + helix(166, 9, 84, 184, 2.5, 3.14) + '" fill="none" stroke="' + A + '" stroke-width="3" stroke-linecap="round"/><path d="' + helix(166, 9, 84, 184, 2.5, 0) + '" fill="none" stroke="' + B + '" stroke-width="3" stroke-linecap="round"/>';
    if (n >= 3) o += '<polygon points="96,78 102,52 110,74 118,52 124,78" fill="url(#k' + id + ')" stroke="#d6ffe8" stroke-opacity=".6"/>';
    if (n <= 1) { // eyes: one, two or three, as the genome says
      var pu = n ? A : '#1a1033';
      if (g.eyes === 1) o += '<circle cx="110" cy="124" r="17" fill="#fff"/><circle cx="112" cy="126" r="8" fill="' + pu + '"/>';
      else { o += '<circle cx="90" cy="128" r="10" fill="#fff"/><circle cx="130" cy="128" r="10" fill="#fff"/><circle cx="92" cy="130" r="5" fill="' + pu + '"/><circle cx="128" cy="130" r="5" fill="' + pu + '"/>'; if (g.eyes === 3) o += '<circle cx="110" cy="104" r="6" fill="#fff"/><circle cx="110" cy="105" r="3" fill="' + pu + '"/>'; }
      o += '<path d="M98 154 Q110 164 122 154" fill="none" stroke="#1a1033" stroke-width="3" stroke-linecap="round"/>';
    } else if (n === 2) o += '<rect x="76" y="116" width="68" height="18" rx="9" fill="#05030c" stroke="' + A + '" stroke-width="2"/><rect x="84" y="123" width="52" height="4" rx="2" fill="' + A + '"/><path d="M96 156 Q110 166 124 156" fill="none" stroke="#05030c" stroke-width="3" stroke-linecap="round"/>';
    else o += '<polygon points="76,122 102,128 100,138 78,134" fill="' + (n === 4 ? '#e8fff0' : A) + '"/><polygon points="144,122 118,128 120,138 142,134" fill="' + (n === 4 ? '#e8fff0' : A) + '"/><path d="M92 154 Q110 164 128 154 L124 160 Q110 168 96 160Z" fill="#05030c"/><polygon points="98,156 102,166 106,157" fill="#fff"/><polygon points="122,156 118,166 114,157" fill="#fff"/>';
    if (n >= 4) o += '<polygon points="84,76 88,54 98,66 110,46 122,66 132,54 136,76" fill="' + GOLD + '" stroke="#fff3c4"/><rect x="84" y="74" width="52" height="6" fill="#e0a92a"/><circle cx="110" cy="62" r="3" fill="#ff5d8f"/><circle cx="94" cy="68" r="2.4" fill="' + A + '"/><circle cx="126" cy="68" r="2.4" fill="' + B + '"/>';
    return o + '</g></svg>';
  }
  return { genomeFromMint: genomeFromMint, creatureSvg: creatureSvg, formFor: formFor };
});
