import { contextBridge, ipcRenderer } from 'electron';
import type { OfflineStoreState } from '@exam-portal/types';

export type OfflineBridge = {
  getState: () => Promise<OfflineStoreState>;
  setState: (state: OfflineStoreState) => Promise<OfflineStoreState>;
};

const offline: OfflineBridge = {
  getState: () => ipcRenderer.invoke('offline:get-state'),
  setState: (state) => ipcRenderer.invoke('offline:set-state', state),
};

contextBridge.exposeInMainWorld('examineryOffline', offline);
