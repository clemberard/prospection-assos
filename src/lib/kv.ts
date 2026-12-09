/**
 * Petit stockage clé → valeur. IndexedDB dans le navigateur (accepte les Blob,
 * pas de limite de 5 Mo comme localStorage), mémoire pour les tests.
 */
export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
}

export class MemoryKV implements KeyValueStore {
  private readonly map = new Map<string, unknown>();

  async get<T>(key: string): Promise<T | undefined> {
    return this.map.get(key) as T | undefined;
  }
  async set(key: string, value: unknown): Promise<void> {
    this.map.set(key, structuredClone(value));
  }
  async del(key: string): Promise<void> {
    this.map.delete(key);
  }
}

function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export class IndexedDbKV implements KeyValueStore {
  private db?: Promise<IDBDatabase>;
  private readonly dbName: string;
  private readonly storeName = 'kv';

  constructor(dbName = 'prospection-assos') {
    this.dbName = dbName;
  }

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(this.storeName);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return this.db;
  }

  private async store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
    const db = await this.open();
    return db.transaction(this.storeName, mode).objectStore(this.storeName);
  }

  async get<T>(key: string): Promise<T | undefined> {
    return promisify((await this.store('readonly')).get(key)) as Promise<T | undefined>;
  }
  async set(key: string, value: unknown): Promise<void> {
    await promisify((await this.store('readwrite')).put(value, key));
  }
  async del(key: string): Promise<void> {
    await promisify((await this.store('readwrite')).delete(key));
  }
}
