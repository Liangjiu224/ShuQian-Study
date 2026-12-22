import type { MergeStats } from './backup';

export interface LanSyncHostMergeRecord {
  at: number;
  stats: MergeStats;
}

interface LanSyncSessionOptions {
  importSettings: boolean;
  includeApiKeys: boolean;
}

let hostOptions: LanSyncSessionOptions = {
  importSettings: true,
  includeApiKeys: false,
};

let lastHostMerged: LanSyncHostMergeRecord | null = null;
const mergeListeners = new Set<(rec: LanSyncHostMergeRecord) => void>();

export function setLanSyncHostOptions(opts: Partial<LanSyncSessionOptions>): void {
  hostOptions = {
    importSettings: opts.importSettings ?? hostOptions.importSettings,
    includeApiKeys: opts.includeApiKeys ?? hostOptions.includeApiKeys,
  };
}

export function getLanSyncHostOptions(): LanSyncSessionOptions {
  return { ...hostOptions };
}

export function publishLanSyncHostMerged(rec: LanSyncHostMergeRecord): void {
  lastHostMerged = rec;
  for (const listener of mergeListeners) {
    listener(rec);
  }
}

export function getLastLanSyncHostMerged(): LanSyncHostMergeRecord | null {
  return lastHostMerged;
}

export function subscribeLanSyncHostMerged(
  cb: (rec: LanSyncHostMergeRecord) => void
): () => void {
  mergeListeners.add(cb);
  return () => {
    mergeListeners.delete(cb);
  };
}
