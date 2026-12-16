import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

const on = (channel: string) => (listener: (value: unknown) => void) => {
  const handler = (_event: IpcRendererEvent, value: unknown) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('desktop', {
  getData: () => ipcRenderer.invoke('data:get'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (input: unknown) => ipcRenderer.invoke('settings:save', input),
  syncNow: () => ipcRenderer.invoke('sync:now'),
  importZip: () => ipcRenderer.invoke('sync:import'),
  forget: () => ipcRenderer.invoke('data:forget'),
  onDataUpdated: on('data:updated'),
  onSyncStatus: on('sync:status'),
  onOpenSettings: on('settings:open'),
});
