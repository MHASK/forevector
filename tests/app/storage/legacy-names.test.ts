import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, test } from 'bun:test'

import { moveDatabase, moveStorageKeys } from '@/app/storage/legacy-names'

class MemoryStorage implements Storage {
  #items = new Map<string, string>()
  get length() {
    return this.#items.size
  }
  clear() {
    this.#items.clear()
  }
  getItem(key: string) {
    return this.#items.get(key) ?? null
  }
  key(index: number) {
    return [...this.#items.keys()][index] ?? null
  }
  removeItem(key: string) {
    this.#items.delete(key)
  }
  setItem(key: string, value: string) {
    this.#items.set(key, value)
  }
}

describe('legacy names', () => {
  let storage: MemoryStorage
  beforeEach(() => {
    storage = new MemoryStorage()
  })

  test('moves old keys to the new names and keeps a value already set under a new one', () => {
    storage.setItem('open-pencil:theme', 'dark')
    storage.setItem('open-pencil-locale', 'pl')
    storage.setItem('open-pencil:recent-documents', '[1]')
    storage.setItem('onnich:recent-documents', '[2]')
    storage.setItem('other', 'x')
    expect(moveStorageKeys(storage)).toBe(2)
    expect(storage.getItem('onnich:theme')).toBe('dark')
    expect(storage.getItem('onnich-locale')).toBe('pl')
    expect(storage.getItem('onnich:recent-documents')).toBe('[2]')
    expect(storage.getItem('open-pencil:theme')).toBeNull()
    expect(storage.getItem('other')).toBe('x')
  })

  test('copies a database with its stores, indexes and records, then deletes it', async () => {
    const old = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('open-pencil-move-test', 3)
      req.onupgradeneeded = () => {
        const chats = req.result.createObjectStore('chats', { keyPath: 'id' })
        chats.createIndex('byFile', 'file', { unique: false })
        req.result.createObjectStore('meta')
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'))
    })
    const tx = old.transaction(['chats', 'meta'], 'readwrite')
    tx.objectStore('chats').put({ id: 'a', file: 'f' })
    tx.objectStore('meta').put({ k: 1 }, 'master-key')
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve()
    })
    old.close()

    expect(await moveDatabase('open-pencil-move-test', 'onnich-move-test')).toBe(true)
    const names = (await indexedDB.databases()).map((db) => db.name)
    expect(names).toContain('onnich-move-test')
    expect(names).not.toContain('open-pencil-move-test')
    const moved = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('onnich-move-test')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'))
    })
    expect(moved.version).toBe(3)
    const read = moved.transaction(['chats', 'meta'])
    const chat = await new Promise((resolve) => {
      const req = read.objectStore('chats').index('byFile').get('f')
      req.onsuccess = () => resolve(req.result)
    })
    const meta = await new Promise((resolve) => {
      const req = read.objectStore('meta').get('master-key')
      req.onsuccess = () => resolve(req.result)
    })
    expect(chat).toEqual({ id: 'a', file: 'f' })
    expect(meta).toEqual({ k: 1 })
    moved.close()
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.deleteDatabase('onnich-move-test')
      req.onsuccess = () => resolve()
      req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'))
    })
  })
})
