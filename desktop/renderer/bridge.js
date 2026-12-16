// Stands in for Apps Script's `google.script.run`, so the shared UI needs no desktop branches.
(function () {
  // The main process owns the data on disk; do not keep a second copy of member data here.
  const setItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    if (key !== DATA_CONSTANTS.CACHE_KEY) setItem.call(this, key, value);
  };

  const server = {
    getAppData: () => window.desktop.getData(),
    createGitHubIssue: async () => ({
      success: false,
      error: 'Feedback cannot be sent from the desktop app. Please open an issue at github.com/rsf123/readiness-hub.',
    }),
  };

  const runner = (success, failure) => {
    const api = {
      withSuccessHandler: (handler) => runner(handler, failure),
      withFailureHandler: (handler) => runner(success, handler),
    };
    for (const name of Object.keys(server)) {
      api[name] = (...args) => { server[name](...args).then(success, failure); };
    }
    return api;
  };

  window.google = { script: { run: runner(() => {}, console.error) } };
})();
