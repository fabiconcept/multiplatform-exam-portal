import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import type { OfflineStoreState } from '@exam-portal/types';

const EMPTY: OfflineStoreState = { packs: [], records: [], catalog: null };

let cache: OfflineStoreState | null = null;

function storePath(): string {
  const dir = path.join(app.getPath('userData'), 'offline');
  return path.join(dir, 'offline-store.json');
}

function load(): OfflineStoreState {
  if (cache) return cache;
  try {
    const raw = fs.readFileSync(storePath(), 'utf8');
    const parsed = JSON.parse(raw) as Partial<OfflineStoreState>;
    cache = {
      packs: Array.isArray(parsed.packs) ? parsed.packs : [],
      records: Array.isArray(parsed.records) ? parsed.records : [],
      catalog: parsed.catalog ?? null,
    };
  } catch {
    cache = { ...EMPTY, packs: [], records: [] };
  }
  return cache;
}

function persist(state: OfflineStoreState): void {
  const file = storePath();
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state), 'utf8');
  fs.renameSync(tmp, file);
}

export function getOfflineState(): OfflineStoreState {
  return load();
}

export function setOfflineState(next: OfflineStoreState): OfflineStoreState {
  const state: OfflineStoreState = {
    packs: Array.isArray(next.packs) ? next.packs : [],
    records: Array.isArray(next.records) ? next.records : [],
    catalog: next.catalog ?? null,
  };
  cache = state;
  try {
    persist(state);
  } catch (err) {
    console.error('Failed to persist offline store:', err);
  }
  return state;
}
