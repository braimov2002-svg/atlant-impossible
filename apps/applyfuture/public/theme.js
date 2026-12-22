// Runs before the page is drawn, so a dark screen does not flash white first.
(function () {
  var t = null;
  try { t = localStorage.getItem('apply_theme'); } catch (e) {}
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
})();
