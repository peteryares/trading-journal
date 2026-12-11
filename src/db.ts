// Small IndexedDB wrapper. IndexedDB holds far more than localStorage,
// so pasted screenshots don't hit the ~5 MB limit.

export type Outcome = '' | 'Win' | 'Loss' | 'Breakeven';

export interface Entry {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  symbol: string;
  side: '' | 'Buy' | 'Sell';
  outcome: Outcome;
  notes: string;
  images: string[]; // data URLs
  createdAt: number;
  updatedAt: number;
}

const DB_NAME = 'trade-journal';
const STORE = 'entries';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const dbPromise = open();

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await dbPromise;
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const getAll = () => run<Entry[]>('readonly', (s) => s.getAll() as IDBRequest<Entry[]>);
export const save = (e: Entry) => run('readwrite', (s) => s.put(e));
export const remove = (id: string) => run('readwrite', (s) => s.delete(id));
