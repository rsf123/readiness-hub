// Desktop build only. The Apps Script and web preview versions use the Tailwind CDN.
module.exports = {
  content: ['./*.html', './desktop/renderer/*.jsx'],
  // AppUnitOverview builds these class names at runtime.
  safelist: [{ pattern: /^(text|bg)-(blue|emerald|green|amber|yellow|orange|rose|red|slate)-(500|700)$/ }],
};
