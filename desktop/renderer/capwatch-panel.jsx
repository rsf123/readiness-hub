// The desktop-only CAPWATCH button and settings dialog, in its own React root.
const CapwatchPanel = () => {
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState({ orgId: '', username: '', password: '', autoSync: true });
  const [info, setInfo] = React.useState({ hasPassword: false, lastSync: null });
  const [status, setStatus] = React.useState({ state: 'idle', message: '' });
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    const settings = await window.desktop.getSettings();
    setInfo(settings);
    setStatus(settings.status);
    setForm({ orgId: settings.orgId, username: settings.username, password: '', autoSync: settings.autoSync });
    return settings;
  }, []);

  React.useEffect(() => {
    load().then((settings) => { if (!settings.lastSync) setOpen(true); });
    const offStatus = window.desktop.onSyncStatus(setStatus);
    const offData = window.desktop.onDataUpdated(() => load());
    const offOpen = window.desktop.onOpenSettings(() => { load(); setOpen(true); });
    return () => { offStatus(); offData(); offOpen(); };
  }, [load]);

  const save = async () => {
    setError('');
    try {
      setInfo(await window.desktop.saveSettings(form));
      setForm((current) => ({ ...current, password: '' }));
      return true;
    } catch (e) {
      setError(e.message.replace(/^.*Error: /, ''));
      return false;
    }
  };

  const syncing = status.state === 'syncing';
  const field = (key, label, type) => (
    <label className="block mb-3 text-sm font-semibold text-slate-700">
      {label}
      <input
        type={type}
        autoComplete="off"
        value={form[key]}
        placeholder={key === 'password' && info.hasPassword ? 'Saved (leave blank to keep)' : ''}
        onChange={(event) => setForm({ ...form, [key]: event.target.value })}
        className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-normal"
      />
    </label>
  );

  return (
    <React.Fragment>
      <button
        onClick={() => { load(); setOpen(true); }}
        className={`fixed bottom-6 left-6 z-40 rounded-full px-4 py-2 text-sm font-semibold text-white shadow-lg ${status.state === 'error' ? 'bg-rose-600' : 'bg-blue-700'}`}
      >
        {syncing ? 'Syncing CAPWATCH…' : status.state === 'error' ? 'CAPWATCH sync failed' : 'CAPWATCH'}
      </button>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 p-4" role="dialog" aria-modal="true">
          <div className="max-h-full w-full max-w-md overflow-auto rounded-lg bg-white p-6 shadow-xl">
            <h2 className="mb-1 text-xl font-bold text-slate-800">CAPWATCH data</h2>
            <p className="mb-4 text-xs text-slate-500">
              Last synced: {info.lastSync ? new Date(info.lastSync).toLocaleString() : 'never'}. The password is encrypted by this computer's keychain.
            </p>
            {field('orgId', 'ORGID (organization ID number)', 'text')}
            {field('username', 'eServices username (CAPID)', 'text')}
            {field('password', 'eServices password', 'password')}
            <label className="mb-4 flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={form.autoSync} onChange={(e) => setForm({ ...form, autoSync: e.target.checked })} />
              Sync automatically when the app starts
            </label>
            {(error || status.message) && (
              <p className={`mb-4 text-sm ${error || status.state === 'error' ? 'text-rose-700' : 'text-slate-600'}`}>{error || status.message}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <button disabled={syncing} onClick={async () => { if (await save()) await window.desktop.syncNow(); }} className="rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                Save and sync now
              </button>
              <button onClick={() => window.desktop.importZip()} className="rounded border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">
                Import ZIP…
              </button>
              <button onClick={async () => { if (await save()) setOpen(false); }} className="rounded border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">
                Save
              </button>
              <button onClick={() => setOpen(false)} className="ml-auto rounded px-4 py-2 text-sm text-slate-500">Close</button>
            </div>
            <button
              onClick={() => { if (confirm('Delete the saved login and all downloaded member data from this computer?')) window.desktop.forget(); }}
              className="mt-4 text-xs text-rose-700 underline"
            >
              Delete login and data from this computer
            </button>
          </div>
        </div>
      )}
    </React.Fragment>
  );
};

const panelRoot = document.body.appendChild(document.createElement('div'));
ReactDOM.createRoot(panelRoot).render(<CapwatchPanel />);
