import type { ArticleContentBlocks } from '@/features/redaccion/utils/contentBlocks';

const DB_NAME = 'mypublish-redaccion-drafts';
const DB_VERSION = 1;
const STORE_NAME = 'drafts';

export interface LocalArticleDraft {
  key: string;
  assetId: number;
  userId: number;
  contentBlocks: ArticleContentBlocks;
  savedAt: string;
  baseUpdatedAt: string | null;
}

export function buildDraftKey(assetId: number, userId: number): string {
  return `${userId}:${assetId}`;
}

function openDraftDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveLocalDraft(params: {
  assetId: number;
  userId: number;
  contentBlocks: ArticleContentBlocks;
  baseUpdatedAt: string | null;
}): Promise<LocalArticleDraft | null> {
  const draft: LocalArticleDraft = {
    key: buildDraftKey(params.assetId, params.userId),
    assetId: params.assetId,
    userId: params.userId,
    contentBlocks: params.contentBlocks,
    savedAt: new Date().toISOString(),
    baseUpdatedAt: params.baseUpdatedAt,
  };

  const db = await openDraftDb();
  if (!db) {
    return draft;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(draft);
      tx.oncomplete = () => {
        db.close();
        resolve(draft);
      };
      tx.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function loadLocalDraft(
  assetId: number,
  userId: number,
): Promise<LocalArticleDraft | null> {
  const db = await openDraftDb();
  if (!db) {
    return null;
  }

  const key = buildDraftKey(assetId, userId);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).get(key);
      request.onsuccess = () => {
        db.close();
        resolve((request.result as LocalArticleDraft | undefined) ?? null);
      };
      request.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function clearLocalDraft(assetId: number, userId: number): Promise<void> {
  const db = await openDraftDb();
  if (!db) {
    return;
  }

  const key = buildDraftKey(assetId, userId);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

/** Returns true when a stored local draft is strictly newer than the server's latest version timestamp. */
export function isDraftNewerThanAsset(
  draft: LocalArticleDraft | null,
  assetUpdatedAt: string | null | undefined,
): boolean {
  if (!draft) return false;
  if (!assetUpdatedAt) return true;
  const draftMs = Date.parse(draft.savedAt);
  const assetMs = Date.parse(assetUpdatedAt);
  if (Number.isNaN(draftMs) || Number.isNaN(assetMs)) {
    return true;
  }
  return draftMs > assetMs;
}
