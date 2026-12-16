import { app, BrowserWindow, dialog, ipcMain, Menu, net, safeStorage, shell } from 'electron';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createStore } from './store';
import { createSync } from './sync';
import { initAutoUpdate } from './updater';

let window: BrowserWindow | null = null;
const send = (channel: string, value?: unknown) => window?.webContents.send(channel, value);

function createWindow(): void {
  window = new BrowserWindow({
    width: 1400,
    height: 900,
    title: 'CAP Readiness Hub',
    webPreferences: { preload: join(__dirname, '../preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  // The page only ever shows our own bundled file; anything else opens in the real browser.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (url !== window?.webContents.getURL()) event.preventDefault();
  });
  window.on('closed', () => (window = null));
  void window.loadFile(join(__dirname, '../renderer/index.html'));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => window?.focus());

  void app.whenReady().then(() => {
    const store = createStore(app.getPath('userData'), safeStorage);
    const sync = createSync({
      store,
      onStatus: (status) => send('sync:status', status),
      onData: () => send('data:updated'),
      // Electron's network stack, so system proxy settings are honoured.
      fetchImpl: (input, init) => net.fetch(input as string, init),
    });

    const importZip = async () => {
      const picked = await dialog.showOpenDialog({ filters: [{ name: 'CAPWATCH ZIP', extensions: ['zip'] }], properties: ['openFile'] });
      if (picked.canceled) return sync.status();
      try {
        return await sync.importZip(await readFile(picked.filePaths[0]));
      } catch (error) {
        dialog.showErrorBox('Import failed', (error as Error).message);
        return sync.status();
      }
    };

    // The password goes in and never comes back out to the page.
    const view = () => {
      const { orgId, autoSync, lastSync } = store.settings();
      const credentials = store.credentials();
      return { orgId, autoSync, lastSync, username: credentials?.username ?? '', hasPassword: !!credentials, status: sync.status() };
    };

    ipcMain.handle('data:get', () => JSON.stringify(store.payload() ?? { config: {}, data: {}, meta: {} }));
    ipcMain.handle('settings:get', view);
    ipcMain.handle('settings:save', (_event, input: { orgId: string; username: string; password: string; autoSync: boolean }) => {
      const orgId = input.orgId.trim();
      if (orgId && !/^\d+$/.test(orgId)) throw new Error('ORGID must be a number.');
      const username = input.username.trim();
      const saved = store.credentials();
      const password = input.password || (saved?.username === username ? saved.password : '');
      if (username && password) store.saveCredentials({ username, password });
      store.saveSettings({ orgId, autoSync: input.autoSync, ...(input.password ? { authFailed: false } : {}) });
      return view();
    });
    ipcMain.handle('sync:now', () => sync.now());
    ipcMain.handle('sync:import', importZip);
    ipcMain.handle('data:forget', () => {
      store.forget();
      window?.reload();
    });

    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        ...(process.platform === 'darwin' ? [{ role: 'appMenu' as const }] : []),
        {
          label: 'Data',
          submenu: [
            { label: 'Sync CAPWATCH Now', accelerator: 'CmdOrCtrl+Shift+S', click: () => void sync.now() },
            { label: 'Import CAPWATCH ZIP…', click: () => void importZip() },
            { label: 'CAPWATCH Settings…', accelerator: 'CmdOrCtrl+,', click: () => send('settings:open') },
            ...(process.platform === 'darwin' ? [] : [{ type: 'separator' as const }, { role: 'quit' as const }]),
          ],
        },
        { role: 'editMenu' },
        { role: 'viewMenu' },
        { role: 'windowMenu' },
      ]),
    );

    createWindow();
    window!.webContents.once('did-finish-load', () => void sync.onStartup());
    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) createWindow();
    });
    initAutoUpdate();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
