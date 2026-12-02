/// <reference types="vite/client" />

import type { OfflineStoreState } from '@exam-portal/types';

declare global {
  interface Window {
    /** Electron preload bridge for the on-disk offline store. */
    examineryOffline?: {
      getState: () => Promise<OfflineStoreState>;
      setState: (state: OfflineStoreState) => Promise<OfflineStoreState>;
    };
  }
}

export {};
