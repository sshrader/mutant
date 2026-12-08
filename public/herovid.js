// The hero clip shows a helix mutating from blue to green and purple. It plays once and stays on the last frame, and
// visitors who have asked their device for less motion get the finished frame as a still picture.
(function () {
  var v = document.getElementById('herovid'); if (!v) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { v.removeAttribute('autoplay'); v.poster = '/media/hero-dna-end.jpg'; v.pause(); while (v.firstChild) v.removeChild(v.firstChild); v.load(); return; }
  var p = v.play && v.play(); if (p && p.catch) p.catch(function () { v.poster = '/media/hero-dna-end.jpg'; });
})();
