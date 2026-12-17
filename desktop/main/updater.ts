import { app, dialog } from 'electron';
import { autoUpdater } from 'electron-updater';

/**
 * Download in the background, install on quit. The channel comes from the running version:
 * X.Y.Z-beta.N (from `dev`) only sees betas, X.Y.Z (from `main`) only sees releases.
 * macOS only auto-updates when the build is signed.
 */
export function initAutoUpdate(): void {
  if (!app.isPackaged) return;
  autoUpdater.on('update-downloaded', (info) => {
    void dialog.showMessageBox({
      type: 'info',
      message: `CAP Readiness Hub ${info.version} is ready.`,
      detail: 'It will be installed the next time you quit the app.',
    });
  });
  autoUpdater.on('error', (error) => console.warn('[updater]', error?.message ?? error));
  autoUpdater.checkForUpdates().catch((error) => console.warn('[updater] check failed:', error?.message ?? error));
}
