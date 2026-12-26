// Bloqueante y fuera de los módulos: fija el tema antes del primer pintado. El botón está en src/shell/theme.ts.
(function () {
  var mode = null;
  try {
    mode = JSON.parse(localStorage.getItem('astra.shell.theme'));
  } catch (_) {}
  if (mode !== 'light' && mode !== 'dark') mode = 'auto';
  var desktop = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  var root = document.documentElement;
  root.dataset.themeMode = mode;
  root.dataset.theme = mode === 'auto' ? desktop : mode;
})();
