/**
 * Світ, з яким працює Claude, зібрано в packages/sync, а там є й сховище браузера.
 * На сервері його немає й ніхто його не кличе; ці назви потрібні лише перевірці
 * типів. Справжніми типами packages/sync перевіряє себе саме.
 */
interface IDBRequest<T> { result: T; error: unknown; onsuccess: unknown; onerror: unknown; onupgradeneeded: unknown }
interface IDBFactory { open(name: string, version: number): IDBRequest<any>; deleteDatabase(name: string): IDBRequest<any> }
interface IDBObjectStore {
  get(key: string): IDBRequest<any>;
  getAll(): IDBRequest<any[]>;
  getAllKeys(): IDBRequest<any[]>;
  put(value: unknown, key: string): IDBRequest<any>;
  delete(key: string): IDBRequest<any>;
  clear(): IDBRequest<any>;
}
interface IDBTransaction { objectStore(name: string): IDBObjectStore; error: unknown; oncomplete: unknown; onabort: unknown }
type IDBDatabase = any;
type BroadcastChannel = any;
declare const indexedDB: any;
declare const BroadcastChannel: any;
