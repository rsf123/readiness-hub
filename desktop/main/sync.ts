/** Startup and on-demand sync: one at a time, and never replacing good data with bad. */
import { CapwatchAuthError, downloadCapwatch, parseCapwatchZip, type DownloadOptions, type Payload } from './capwatch';
import type { Store } from './store';

export interface SyncStatus {
  state: 'idle' | 'syncing' | 'ok' | 'error' | 'unconfigured';
  message: string;
}

export interface SyncDeps {
  store: Store;
  onStatus: (status: SyncStatus) => void;
  onData: () => void;
  download?: (options: DownloadOptions) => Promise<Uint8Array>;
  fetchImpl?: typeof fetch;
}

export function createSync({ store, onStatus, onData, download = downloadCapwatch, fetchImpl }: SyncDeps) {
  let status: SyncStatus = { state: 'idle', message: '' };
  let running: Promise<SyncStatus> | null = null;

  const set = (state: SyncStatus['state'], message: string) => {
    status = { state, message };
    onStatus(status);
    return status;
  };

  const accept = (payload: Payload, message: string) => {
    store.savePayload(payload);
    store.saveSettings({ lastSync: new Date().toISOString() });
    onData();
    return set('ok', message);
  };

  async function run(): Promise<SyncStatus> {
    const { orgId } = store.settings();
    const credentials = store.credentials();
    if (!orgId || !credentials) return set('unconfigured', 'Enter your ORGID and eServices login to sync.');
    set('syncing', 'Downloading CAPWATCH…');
    try {
      const zip = await download({ orgId, ...credentials, fetchImpl });
      const payload = await parseCapwatchZip(zip, 'capwatch-api');
      store.saveSettings({ authFailed: false });
      return accept(payload, 'CAPWATCH is up to date.');
    } catch (error) {
      if (error instanceof CapwatchAuthError) store.saveSettings({ authFailed: true });
      return set('error', (error as Error).message);
    }
  }

  const now = () => (running ??= run().finally(() => (running = null)));

  return {
    status: () => status,
    now,
    async onStartup() {
      const { autoSync, authFailed } = store.settings();
      if (authFailed) return set('error', 'Automatic sync is paused after a rejected login. Re-enter your password.');
      return autoSync ? now() : status;
    },
    async importZip(zip: Uint8Array) {
      return accept(await parseCapwatchZip(zip, 'zip-import'), 'Imported CAPWATCH ZIP.');
    },
  };
}
