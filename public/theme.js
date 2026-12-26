// Bloqueante y fuera de los módulos: fija el tema antes del primer pintado. El botón está en src/shell/theme.ts.
(function () {
  var saved = null;
  try {
    saved = JSON.parse(localStorage.getItem('astra.shell.theme'));
  } catch (_) {}
  var dark = matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = saved === 'light' || saved === 'dark' ? saved : dark ? 'dark' : 'light';
})();
