import type { WarmLampDatabase } from '../types';

export const MEDIA_REF_PREFIX = 'wl-media://';
const OFFLOADABLE_DATA_URL_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i;
const MIN_OFFLOAD_BYTES = 1024;

export interface MediaBlobBackend {
  read: (id: string) => Promise<string | null>;
  write: (id: string, dataUrl: string) => Promise<{ ok: boolean; error?: string }>;
  writeSync?: (id: string, dataUrl: string) => { ok: boolean; error?: string };
  prune?: (keepIds: string[]) => Promise<{ removed?: number } | void>;
}

export function isMediaRef(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(MEDIA_REF_PREFIX) && value.length > MEDIA_REF_PREFIX.length;
}

export function extractMediaId(ref: string): string | null {
  if (!isMediaRef(ref)) return null;
  const id = ref.slice(MEDIA_REF_PREFIX.length).trim();
  return /^[a-z0-9_-]{8,64}$/.test(id) ? id : null;
}

export function isOffloadableDataUrl(value: unknown): value is string {
  return typeof value === 'string' && value.length >= MIN_OFFLOAD_BYTES && OFFLOADABLE_DATA_URL_RE.test(value);
}

/**
 * Computes a collision-resistant deterministic content ID (`img_<16hex>_<lenhex>`) for a data URL.
 */
export function computeMediaId(dataUrl: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < dataUrl.length; i++) {
    const c = dataUrl.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((i & 0xff) << 3);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  const lenHex = dataUrl.length.toString(36);
  return `img_${hex1}${hex2}_${lenHex}`;
}

export interface ExternalizedMediaResult {
  slimDb: WarmLampDatabase;
  referencedIds: Set<string>;
  pendingWrites: Map<string, string>;
}

/**
 * Returns a structural clone of `db` (only along paths containing images) with large inline
 * `data:image/...` strings replaced by `wl-media://<id>` references, collecting deduplicated
 * blobs that are not yet known to `writtenCache`.
 */
export function externalizeDatabaseMedia(
  db: WarmLampDatabase,
  writtenCache?: Set<string>
): ExternalizedMediaResult {
  const referencedIds = new Set<string>();
  const pendingWrites = new Map<string, string>();

  const toRef = (val: string | undefined): string | undefined => {
    if (!val) return val;
    if (isMediaRef(val)) {
      const id = extractMediaId(val);
      if (id) referencedIds.add(id);
      return val;
    }
    if (!isOffloadableDataUrl(val)) return val;
    const id = computeMediaId(val);
    referencedIds.add(id);
    if (!writtenCache?.has(id) && !pendingWrites.has(id)) {
      pendingWrites.set(id, val);
    }
    return `${MEDIA_REF_PREFIX}${id}`;
  };

  const mapStringList = (arr: string[] | undefined): string[] | undefined => {
    if (!Array.isArray(arr) || arr.length === 0) return arr;
    let changed = false;
    const next = arr.map((item) => {
      const converted = toRef(item) ?? item;
      if (converted !== item) changed = true;
      return converted;
    });
    return changed ? next : arr;
  };

  let materialsChanged = false;
  const materials = db.materials.map((mat) => {
    const nextImgs = mapStringList(mat.sourceImages);
    if (nextImgs === mat.sourceImages) return mat;
    materialsChanged = true;
    return { ...mat, sourceImages: nextImgs };
  });

  let explorationsChanged = false;
  const explorations = (db.explorations || []).map((ex) => {
    const nextImgs = mapStringList(ex.exampleImages);
    if (nextImgs === ex.exampleImages) return ex;
    explorationsChanged = true;
    return { ...ex, exampleImages: nextImgs };
  });

  let chatsChanged = false;
  const chats = (db.chats || []).map((chat) => {
    let msgsChanged = false;
    const messages = (chat.messages || []).map((msg) => {
      const nextImgs = mapStringList(msg.images);
      let attsChanged = false;
      const nextAtts = Array.isArray(msg.attachments)
        ? msg.attachments.map((att) => {
            const nextAttImgs = mapStringList(att.images);
            if (nextAttImgs === att.images) return att;
            attsChanged = true;
            return { ...att, images: nextAttImgs };
          })
        : msg.attachments;

      if (nextImgs === msg.images && !attsChanged) return msg;
      msgsChanged = true;
      return {
        ...msg,
        ...(nextImgs !== msg.images ? { images: nextImgs } : {}),
        ...(attsChanged ? { attachments: nextAtts } : {}),
      };
    });
    if (!msgsChanged) return chat;
    chatsChanged = true;
    return { ...chat, messages };
  });

  const appearance = db.settings.appearance;
  const nextCustomBg = toRef(appearance.customBgDataUrl);
  let themesChanged = false;
  const savedCustomThemes = Array.isArray(appearance.savedCustomThemes)
    ? appearance.savedCustomThemes.map((preset) => {
        const nextPresetBg = toRef(preset.customBgDataUrl);
        if (nextPresetBg === preset.customBgDataUrl) return preset;
        themesChanged = true;
        return { ...preset, customBgDataUrl: nextPresetBg };
      })
    : appearance.savedCustomThemes;

  const settingsChanged = nextCustomBg !== appearance.customBgDataUrl || themesChanged;
  const settings = settingsChanged
    ? {
        ...db.settings,
        appearance: {
          ...appearance,
          ...(nextCustomBg !== appearance.customBgDataUrl ? { customBgDataUrl: nextCustomBg } : {}),
          ...(themesChanged ? { savedCustomThemes } : {}),
        },
      }
    : db.settings;

  const slimDb =
    !materialsChanged && !explorationsChanged && !chatsChanged && !settingsChanged
      ? db
      : {
          ...db,
          ...(materialsChanged ? { materials } : {}),
          ...(explorationsChanged ? { explorations } : {}),
          ...(chatsChanged ? { chats } : {}),
          ...(settingsChanged ? { settings } : {}),
        };

  return { slimDb, referencedIds, pendingWrites };
}

export async function externalizeAndWriteMedia(
  db: WarmLampDatabase,
  backend: MediaBlobBackend,
  writtenCache?: Set<string>
): Promise<{ slimDb: WarmLampDatabase; referencedIds: Set<string>; wroteCount: number }> {
  const { slimDb, referencedIds, pendingWrites } = externalizeDatabaseMedia(db, writtenCache);
  let wroteCount = 0;
  for (const [id, dataUrl] of pendingWrites.entries()) {
    try {
      const res = await backend.write(id, dataUrl);
      if (res.ok) {
        writtenCache?.add(id);
        wroteCount++;
      } else {
        throw new Error(res.error || 'write failed');
      }
    } catch {
      // Revert reference to inline dataUrl if external write fails so nothing is lost
      revertInlineBlobRef(slimDb, `${MEDIA_REF_PREFIX}${id}`, dataUrl);
      referencedIds.delete(id);
    }
  }
  return { slimDb, referencedIds, wroteCount };
}

export function externalizeAndWriteMediaSync(
  db: WarmLampDatabase,
  backend: MediaBlobBackend,
  writtenCache?: Set<string>
): { slimDb: WarmLampDatabase; referencedIds: Set<string> } {
  const { slimDb, referencedIds, pendingWrites } = externalizeDatabaseMedia(db, writtenCache);
  if (!backend.writeSync) {
    for (const [id, dataUrl] of pendingWrites.entries()) {
      revertInlineBlobRef(slimDb, `${MEDIA_REF_PREFIX}${id}`, dataUrl);
      referencedIds.delete(id);
    }
    return { slimDb, referencedIds };
  }
  for (const [id, dataUrl] of pendingWrites.entries()) {
    try {
      const res = backend.writeSync(id, dataUrl);
      if (res.ok) {
        writtenCache?.add(id);
      } else {
        revertInlineBlobRef(slimDb, `${MEDIA_REF_PREFIX}${id}`, dataUrl);
        referencedIds.delete(id);
      }
    } catch {
      revertInlineBlobRef(slimDb, `${MEDIA_REF_PREFIX}${id}`, dataUrl);
      referencedIds.delete(id);
    }
  }
  return { slimDb, referencedIds };
}

function revertInlineBlobRef(targetDb: WarmLampDatabase, ref: string, dataUrl: string): void {
  const replaceArr = (arr?: string[]) => {
    if (!Array.isArray(arr)) return;
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] === ref) arr[i] = dataUrl;
    }
  };
  for (const mat of targetDb.materials || []) replaceArr(mat.sourceImages);
  for (const ex of targetDb.explorations || []) replaceArr(ex.exampleImages);
  for (const chat of targetDb.chats || []) {
    for (const msg of chat.messages || []) {
      replaceArr(msg.images);
      for (const att of msg.attachments || []) replaceArr(att.images);
    }
  }
  if (targetDb.settings?.appearance?.customBgDataUrl === ref) {
    targetDb.settings.appearance.customBgDataUrl = dataUrl;
  }
  for (const preset of targetDb.settings?.appearance?.savedCustomThemes || []) {
    if (preset.customBgDataUrl === ref) preset.customBgDataUrl = dataUrl;
  }
}

/**
 * Resolves all `wl-media://<id>` references on a parsed database back into inline `data:image/...` strings
 * BEFORE normalization/rendering, caching loaded IDs in `writtenCache`. Missing blobs are dropped safely.
 */
export async function hydrateDatabaseMedia(
  parsed: Partial<WarmLampDatabase>,
  backend: MediaBlobBackend,
  writtenCache?: Set<string>
): Promise<Partial<WarmLampDatabase>> {
  const neededIds = new Set<string>();
  const collectRef = (val: unknown) => {
    if (!isMediaRef(val)) return;
    const id = extractMediaId(val);
    if (id) neededIds.add(id);
  };
  const collectArr = (arr: unknown) => {
    if (!Array.isArray(arr)) return;
    for (const item of arr) collectRef(item);
  };

  for (const mat of parsed.materials || []) collectArr(mat?.sourceImages);
  for (const ex of parsed.explorations || []) collectArr(ex?.exampleImages);
  for (const chat of parsed.chats || []) {
    for (const msg of chat?.messages || []) {
      collectArr(msg?.images);
      for (const att of msg?.attachments || []) collectArr(att?.images);
    }
  }
  collectRef(parsed.settings?.appearance?.customBgDataUrl);
  for (const preset of parsed.settings?.appearance?.savedCustomThemes || []) {
    collectRef(preset?.customBgDataUrl);
  }

  if (neededIds.size === 0) return parsed;

  const resolvedMap = new Map<string, string | null>();
  await Promise.all(
    Array.from(neededIds).map(async (id) => {
      try {
        const val = await backend.read(id);
        if (val && isOffloadableDataUrl(val)) {
          resolvedMap.set(id, val);
          writtenCache?.add(id);
        } else {
          resolvedMap.set(id, null);
        }
      } catch {
        resolvedMap.set(id, null);
      }
    })
  );

  const resolveArr = (arr?: string[]): string[] | undefined => {
    if (!Array.isArray(arr)) return arr;
    const out: string[] = [];
    for (const item of arr) {
      if (!isMediaRef(item)) {
        out.push(item);
        continue;
      }
      const id = extractMediaId(item);
      const loaded = id ? resolvedMap.get(id) : null;
      if (loaded) out.push(loaded);
    }
    return out;
  };

  for (const mat of parsed.materials || []) {
    if (mat?.sourceImages) mat.sourceImages = resolveArr(mat.sourceImages);
  }
  for (const ex of parsed.explorations || []) {
    if (ex?.exampleImages) ex.exampleImages = resolveArr(ex.exampleImages);
  }
  for (const chat of parsed.chats || []) {
    for (const msg of chat?.messages || []) {
      if (msg?.images) msg.images = resolveArr(msg.images);
      for (const att of msg?.attachments || []) {
        if (att?.images) att.images = resolveArr(att.images);
      }
    }
  }
  const appBg = parsed.settings?.appearance?.customBgDataUrl;
  if (appBg && isMediaRef(appBg)) {
    const id = extractMediaId(appBg);
    const loaded = id ? resolvedMap.get(id) : null;
    parsed.settings!.appearance.customBgDataUrl = loaded || undefined;
  }
  for (const preset of parsed.settings?.appearance?.savedCustomThemes || []) {
    if (preset?.customBgDataUrl && isMediaRef(preset.customBgDataUrl)) {
      const id = extractMediaId(preset.customBgDataUrl);
      const loaded = id ? resolvedMap.get(id) : null;
      preset.customBgDataUrl = loaded || undefined;
    }
  }

  return parsed;
}
