import type { PhotoMarking } from '../studio/trainingStore';

export interface TrainerHandoffPayload {
  id: string;
  createdAt: number;
  imageDataUrl: string;
  fileName: string;
  backImageDataUrl?: string;
  detailImageDataUrl?: string;
  inputMode?: 'photo' | 'sketch';
  plan?: Record<string, any> | null;
  markings?: PhotoMarking[];
  notes?: string;
}

const DB_NAME = 'alkurdi_trainer_handoff_db';
const STORE_NAME = 'handoffs';
const LS_PREFIX = 'alkurdi_trainer_handoff_';
const TTL_MS = 30 * 60 * 1000; // 30 minutes

function openHandoffDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

async function cleanupExpiredIdb(db: IDBDatabase): Promise<void> {
  const cutoff = Date.now() - TTL_MS;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const val = cursor.value as TrainerHandoffPayload | undefined;
        if (!val || typeof val.createdAt !== 'number' || val.createdAt < cutoff) {
          cursor.delete();
        }
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function cleanupExpiredLocalStorage(): void {
  const cutoff = Date.now() - TTL_MS;
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LS_PREFIX)) keys.push(k);
    }
    for (const k of keys) {
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as TrainerHandoffPayload;
        if (!parsed?.createdAt || parsed.createdAt < cutoff) {
          localStorage.removeItem(k);
        }
      } catch {
        localStorage.removeItem(k);
      }
    }
  } catch (err) {
    console.warn('[trainerHandoff] localStorage cleanup failed:', err);
  }
}

export async function saveTrainerHandoff(
  input: Omit<TrainerHandoffPayload, 'id' | 'createdAt'>,
): Promise<string> {
  const id = `ho_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const payload: TrainerHandoffPayload = {
    ...input,
    id,
    createdAt: Date.now(),
  };

  cleanupExpiredLocalStorage();

  // Prefer IndexedDB so large images never hit localStorage 5MB quota
  try {
    const db = await openHandoffDb();
    await cleanupExpiredIdb(db);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(payload);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB put failed'));
    });
    db.close();
    return id;
  } catch (idbErr) {
    console.warn('[trainerHandoff] IndexedDB failed, trying localStorage fallback:', idbErr);
  }

  // Fallback to localStorage
  try {
    localStorage.setItem(`${LS_PREFIX}${id}`, JSON.stringify(payload));
    return id;
  } catch (lsErr) {
    console.error('[trainerHandoff] localStorage fallback failed:', lsErr);
    throw new Error('تعذر حفظ الصورة مؤقتاً لنقلها إلى ورشة التدريب (المساحة المحلية ممتلئة).');
  }
}

export async function consumeTrainerHandoff(id: string): Promise<TrainerHandoffPayload | null> {
  if (!id || !id.trim()) return null;
  const cleanId = id.trim();
  const cutoff = Date.now() - TTL_MS;

  // Try IndexedDB first
  try {
    const db = await openHandoffDb();
    const record = await new Promise<TrainerHandoffPayload | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(cleanId);
      getReq.onsuccess = () => {
        const val = (getReq.result as TrainerHandoffPayload | undefined) || null;
        if (val) store.delete(cleanId);
        resolve(val);
      };
      getReq.onerror = () => reject(getReq.error || new Error('IndexedDB get failed'));
    });
    await cleanupExpiredIdb(db);
    db.close();
    if (record && record.createdAt >= cutoff) return record;
  } catch (idbErr) {
    console.warn('[trainerHandoff] IndexedDB read failed, checking localStorage:', idbErr);
  }

  // Fallback to localStorage
  try {
    const key = `${LS_PREFIX}${cleanId}`;
    const raw = localStorage.getItem(key);
    if (raw) {
      localStorage.removeItem(key);
      const parsed = JSON.parse(raw) as TrainerHandoffPayload;
      if (parsed && parsed.createdAt >= cutoff) return parsed;
    }
  } catch (lsErr) {
    console.warn('[trainerHandoff] localStorage read failed:', lsErr);
  }

  return null;
}
