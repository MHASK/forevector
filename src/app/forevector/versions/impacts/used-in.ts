/**
 * Forevector: where a component is used across the files this device has opened ("Used in").
 * Each document a tab shows is read once the browser is idle, and again after each save: for each
 * instance, every key its main component goes by (its id here, the library's own layer id for a
 * library copy, its published key). The counts per file are kept in IndexedDB on this device, so
 * a file closed long ago still answers; never sent anywhere.
 */
import type { DBSchema } from 'idb'
import { shallowRef, watch } from 'vue'

import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'

import type { EditorStore } from '@/app/editor/session'
import { taskFileKey } from '@/app/forevector/work/tasks/view/target'
import { connectAppDatabase, defineAppDatabase } from '@/app/storage/idb/client'
import { onTabDocumentShown } from '@/app/tabs'

import { whenIdle } from './idle'

/** A file's component uses: how many instances go by each key. */
export interface FileUsage {
  readonly fileKey: string
  readonly name: string
  readonly at: number
  readonly keys: Readonly<Record<string, number>>
}

/** The keys a component goes by in any file: its id, its library layer id and its published key. */
export function componentKeys(
  node: Pick<SceneNode, 'id' | 'libraryLayerId' | 'componentKey'>
): string[] {
  return [node.id, node.libraryLayerId, node.componentKey].filter(
    (key): key is string => typeof key === 'string' && key.length > 0
  )
}

/** How many instances in `graph` copy each component key. */
export function componentUsage(graph: SceneGraph): Record<string, number> {
  const keys: Record<string, number> = {}
  for (const node of graph.getAllNodes()) {
    if (node.type !== 'INSTANCE' || !node.componentId) continue
    const component = graph.getNode(node.componentId)
    for (const key of component ? componentKeys(component) : [node.componentId]) {
      keys[key] = (keys[key] ?? 0) + 1
    }
  }
  return keys
}

/** A file that uses a component, and how many times. */
export interface UsedInFile {
  readonly fileKey: string
  readonly name: string
  readonly uses: number
}

/** The files among `usages` using any of `keys`, the most uses first. */
export function filesUsing(usages: Iterable<FileUsage>, keys: readonly string[]): UsedInFile[] {
  const out: UsedInFile[] = []
  for (const usage of usages) {
    // One instance can count under several keys of the same component: take the largest.
    const uses = keys.reduce((most, key) => Math.max(most, usage.keys[key] ?? 0), 0)
    if (uses > 0) out.push({ fileKey: usage.fileKey, name: usage.name, uses })
  }
  return out.toSorted((a, b) => b.uses - a.uses || a.name.localeCompare(b.name))
}

interface UsedInDatabase extends DBSchema {
  files: { key: string; value: FileUsage }
}

const USED_IN_DATABASE = defineAppDatabase<UsedInDatabase>({
  name: 'fv-versions-used-in',
  version: 1,
  callbacks: {
    upgrade(database) {
      if (!database.objectStoreNames.contains('files')) database.createObjectStore('files')
    }
  }
})

export interface UsageStore {
  put(usage: FileUsage): Promise<void>
  all(): Promise<FileUsage[]>
}

function idbUsageStore(): UsageStore {
  const database = connectAppDatabase(USED_IN_DATABASE)
  return {
    async put(usage) {
      await (await database.open()).put('files', usage, usage.fileKey)
    },
    async all() {
      return (await database.open()).getAll('files')
    }
  }
}

/** A store in memory, for tests and where IndexedDB is missing. */
export function createMemoryUsageStore(): UsageStore {
  const held = new Map<string, FileUsage>()
  return {
    async put(usage) {
      held.set(usage.fileKey, usage)
    },
    async all() {
      return [...held.values()]
    }
  }
}

let store: UsageStore | null = null

function usageStore(): UsageStore {
  store ??= typeof indexedDB === 'undefined' ? createMemoryUsageStore() : idbUsageStore()
  return store
}

/** Replaces where usage is kept, for tests. */
export function setUsageStore(next: UsageStore | null): void {
  store = next
}

/** Every file's usage this device holds, read again after each index. */
export const fileUsages = shallowRef<readonly FileUsage[]>([])
let loaded = false

/** Reads what this device holds, once; later indexes keep it current. */
export async function loadFileUsages(): Promise<void> {
  if (loaded) return
  loaded = true
  fileUsages.value = await usageStore()
    .all()
    .catch(() => [])
}

/** Reads a tab's document now and keeps its usage. */
export async function indexDocument(target: EditorStore, now = Date.now()): Promise<void> {
  const usage: FileUsage = {
    fileKey: taskFileKey(target),
    name: target.state.documentName,
    at: now,
    keys: componentUsage(target.graph)
  }
  await usageStore().put(usage)
  fileUsages.value = [...fileUsages.value.filter((each) => each.fileKey !== usage.fileKey), usage]
}

/** Indexes each document a tab shows, on idle, and again after it saves. Returns what stops it. */
export function startUsedInIndex(): () => void {
  void loadFileUsages()
  const stops = new Map<EditorStore, () => void>()
  const index = (target: EditorStore) =>
    whenIdle(() => {
      indexDocument(target).catch((error: unknown) =>
        console.warn('[Versions] Could not index where components are used', error)
      )
    })
  const shown = onTabDocumentShown((target) => {
    stops.get(target)?.()
    let cancel = index(target)
    const saved = watch(
      () => target.hasUnsavedChanges(),
      (dirty, was) => {
        if (dirty || !was) return
        cancel()
        cancel = index(target)
      }
    )
    stops.set(target, () => {
      cancel()
      saved()
    })
  })
  return () => {
    shown.off()
    for (const stop of stops.values()) stop()
    stops.clear()
  }
}
