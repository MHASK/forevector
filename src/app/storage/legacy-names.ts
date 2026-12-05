/**
 * One-shot move of the browser data kept under the names the app had before the rename to the
 * current ones: localStorage and sessionStorage keys, and IndexedDB databases (copied with their
 * stores, indexes and records, then deleted). It runs before anything reads them and marks itself
 * done. Added in beta.6; beta.7 removes this file and its call in `src/main.ts`.
 */

const KEY_PREFIXES = [
  ['open-pencil:', 'onnich:'],
  ['tomadora:', 'onnich:']
] as const

const KEYS = [['open-pencil-locale', 'onnich-locale']] as const

const DATABASES = [
  ['open-pencil-chats', 'onnich-chats'],
  ['open-pencil-credentials', 'onnich-credentials'],
  ['open-pencil-libraries', 'onnich-libraries'],
  ['open-pencil-cloud-local', 'onnich-cloud-local'],
  ['open-pencil-cloud-local-covers', 'onnich-cloud-local-covers'],
  ['open-pencil-cloud-outbox', 'onnich-cloud-outbox'],
  ['open-pencil-recovery', 'onnich-recovery'],
  ['open-pencil-diagnostics', 'onnich-diagnostics'],
  ['open-pencil-skills', 'onnich-skills']
] as const

const DONE_KEY = 'onnich:legacy-names-moved'

interface StoreShape {
  name: string
  keyPath: string | string[] | null
  autoIncrement: boolean
  indexes: Array<{ name: string; keyPath: string | string[]; unique: boolean; multiEntry: boolean }>
}

function renamedKey(key: string): string | null {
  for (const [from, to] of KEY_PREFIXES)
    if (key.startsWith(from)) return to + key.slice(from.length)
  for (const [from, to] of KEYS) if (key === from) return to
  return null
}

/** Moves each old key to its new name, unless the new one is already set. */
export function moveStorageKeys(storage: Storage): number {
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(
    (key): key is string => key !== null
  )
  let moved = 0
  for (const key of keys) {
    const target = renamedKey(key)
    if (target === null) continue
    const value = storage.getItem(key)
    if (value !== null && storage.getItem(target) === null) {
      storage.setItem(target, value)
      moved++
    }
    storage.removeItem(key)
  }
  return moved
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'))
  })
}

function open(name: string, version?: number, shapes?: StoreShape[]): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = version === undefined ? indexedDB.open(name) : indexedDB.open(name, version)
    req.onupgradeneeded = () => {
      for (const shape of shapes ?? []) {
        const store = req.result.createObjectStore(shape.name, {
          keyPath: shape.keyPath ?? undefined,
          autoIncrement: shape.autoIncrement
        })
        for (const index of shape.indexes) {
          store.createIndex(index.name, index.keyPath, {
            unique: index.unique,
            multiEntry: index.multiEntry
          })
        }
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'))
    req.onblocked = () => reject(new Error(`${name} is open elsewhere`))
  })
}

function shapesOf(db: IDBDatabase): StoreShape[] {
  if (db.objectStoreNames.length === 0) return []
  const tx = db.transaction(Array.from(db.objectStoreNames), 'readonly')
  return Array.from(db.objectStoreNames, (name) => {
    const store = tx.objectStore(name)
    return {
      name,
      keyPath: store.keyPath,
      autoIncrement: store.autoIncrement,
      indexes: Array.from(store.indexNames, (indexName) => {
        const index = store.index(indexName)
        return {
          name: indexName,
          keyPath: index.keyPath,
          unique: index.unique,
          multiEntry: index.multiEntry
        }
      })
    }
  })
}

/** Copies `from` into a new database `to` of the same version and shape, then deletes `from`. */
export async function moveDatabase(from: string, to: string): Promise<boolean> {
  const existing = new Set((await indexedDB.databases()).map((db) => db.name))
  if (!existing.has(from) || existing.has(to)) return false
  const source = await open(from)
  try {
    const shapes = shapesOf(source)
    const target = await open(to, source.version, shapes)
    try {
      for (const shape of shapes) {
        const [keys, values] = await Promise.all([
          request(source.transaction(shape.name).objectStore(shape.name).getAllKeys()),
          request(source.transaction(shape.name).objectStore(shape.name).getAll())
        ])
        const tx = target.transaction(shape.name, 'readwrite')
        const store = tx.objectStore(shape.name)
        values.forEach((value, i) => {
          if (shape.keyPath === null) store.put(value, keys[i])
          else store.put(value)
        })
        await new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'))
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction failed'))
        })
      }
    } finally {
      target.close()
    }
  } finally {
    source.close()
  }
  await request(indexedDB.deleteDatabase(from))
  return true
}

/** Moves everything once; a failure leaves the old data in place and is retried next start. */
export async function moveLegacyNames(): Promise<void> {
  if (typeof localStorage === 'undefined') return
  if (localStorage.getItem(DONE_KEY) !== null) return
  moveStorageKeys(localStorage)
  if (typeof sessionStorage !== 'undefined') moveStorageKeys(sessionStorage)
  if (typeof indexedDB !== 'undefined' && 'databases' in indexedDB) {
    for (const [from, to] of DATABASES) await moveDatabase(from, to)
  }
  localStorage.setItem(DONE_KEY, new Date().toISOString())
}
