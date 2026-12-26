// Bloqueante y fuera de los módulos: fija tema e idioma antes del primer pintado.
// Los botones están en src/shell/theme.ts y src/shell/language.ts.
(function () {
  var root = document.documentElement;
  function saved(key, allowed) {
    try {
      var value = JSON.parse(localStorage.getItem('astra.shell.' + key));
      if (allowed.indexOf(value) >= 0) return value;
    } catch (_) {}
    return 'auto';
  }

  var theme = saved('theme', ['light', 'dark']);
  root.dataset.themeMode = theme;
  root.dataset.theme = theme !== 'auto' ? theme : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

  var langs = ['es', 'en'];
  var system = navigator.languages
    .map(function (tag) { return tag.slice(0, 2).toLowerCase(); })
    .filter(function (tag) { return langs.indexOf(tag) >= 0; })[0] || 'en';
  var lang = saved('lang', langs);
  root.dataset.langMode = lang;
  root.dataset.systemLang = system;
  root.lang = lang !== 'auto' ? lang : system;
  // El HTML viene en español: en otro idioma no se enseña hasta traducirlo.
  if (root.lang !== 'es') root.dataset.pending = '';
})();
