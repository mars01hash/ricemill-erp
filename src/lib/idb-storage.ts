// Browser storage for the persisted stores.
// The mill's data outgrows localStorage (~5 MB, less once gate photos are added), so the main database lives in
// IndexedDB, which allows hundreds of MB. A write that fails is logged, never thrown, so the app keeps working.
import type { StateStorage } from "zustand/middleware";

const DB_NAME = "tb-erp";
const STORE = "kv";

let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (!dbp)
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  return dbp;
}
function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(req.result as T);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }),
  );
}

function lsGet(name: string) {
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
}
function lsRemove(name: string) {
  try {
    localStorage.removeItem(name);
  } catch {
    /* ignore */
  }
}

/** localStorage that never throws (quota full, private mode, blocked storage). */
export const safeLocalStorage: StateStorage = {
  getItem: lsGet,
  setItem: (name, value) => {
    try {
      localStorage.setItem(name, value);
    } catch (e) {
      console.warn(`Could not save "${name}" to browser storage`, e);
    }
  },
  removeItem: lsRemove,
};

/** IndexedDB key-value storage; falls back to localStorage where IndexedDB is unavailable. */
export const idbStorage: StateStorage = {
  getItem: async (name) => {
    if (typeof indexedDB === "undefined") return lsGet(name);
    try {
      const v = await run<string | undefined>("readonly", (s) => s.get(name));
      if (v != null) return v;
      // first run after the move: bring data over from localStorage and free that space
      const old = lsGet(name);
      if (old != null) {
        await run("readwrite", (s) => s.put(old, name));
        lsRemove(name);
      }
      return old;
    } catch (e) {
      console.warn("IndexedDB unavailable, using localStorage", e);
      return lsGet(name);
    }
  },
  setItem: async (name, value) => {
    if (typeof indexedDB === "undefined") return safeLocalStorage.setItem(name, value);
    try {
      await run("readwrite", (s) => s.put(value, name));
    } catch (e) {
      console.warn(`Could not save "${name}"`, e);
    }
  },
  removeItem: async (name) => {
    lsRemove(name);
    if (typeof indexedDB === "undefined") return;
    try {
      await run("readwrite", (s) => s.delete(name));
    } catch {
      /* ignore */
    }
  },
};
