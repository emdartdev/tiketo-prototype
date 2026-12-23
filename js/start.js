/* Runs before the page is drawn, so the right theme shows from the first frame. */
(function () {
  var saved = '';
  try { saved = localStorage.getItem('tiketo-theme') || ''; } catch (e) {}
  var m = /[?&]theme=(light|dark|system)/.exec(location.search);
  if (m) saved = m[1];
  window.tiketoTheme = saved || 'light';
  var dark = saved === 'dark' || (saved === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  /* The phone screens are drawn 390 wide. Every phone shows them at exactly that width. */
  if (Math.min(screen.width, screen.height) < 600) document.querySelector('meta[name=viewport]').content = 'width=390';
})();
