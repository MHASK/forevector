import { afterEach, describe, expect, test } from 'bun:test'

import { createEditorStore } from '@/app/editor/session'
import type { RunEntry } from '@/app/forevector/versions/history/entries'
import {
  restoreDocument,
  restoreLayer,
  restoreShown
} from '@/app/forevector/versions/history/restore'
import {
  keepRunSnapshot,
  runSnapshot,
  runSnapshotKey
} from '@/app/forevector/versions/history/runs'
import {
  closeFileHistory,
  fileHistoryOf,
  isFileHistoryOpen,
  openFileHistory,
  shownHistoryStore,
  showEntry
} from '@/app/forevector/versions/history/state'
import { versionsEngine } from '@/app/forevector/versions/ports'
import { createMemorySnapshotStore, setSnapshotStore } from '@/app/forevector/versions/snapshots'

/** A document with Hero and Pricing; an agent run renamed both, and the device kept the result. */
async function ranAndKept() {
  setSnapshotStore(createMemorySnapshotStore())
  const store = createEditorStore()
  const page = store.graph.getPages()[0].id
  const hero = store.graph.createNode('FRAME', page, { name: 'Hero', width: 100, height: 50 })
  const pricing = store.graph.createNode('FRAME', page, { name: 'Pricing', width: 100, height: 50 })
  store.graph.updateNode(hero.id, { name: 'Hero dark' })
  store.graph.updateNode(pricing.id, { name: 'Pricing dark' })
  await keepRunSnapshot({ runId: 'run-1', editor: store })
  // A person's edits since the run.
  store.graph.updateNode(hero.id, { name: 'Hero later' })
  store.graph.updateNode(pricing.id, { name: 'Pricing later' })
  const entry: RunEntry = {
    kind: 'run',
    id: 'run:run-1',
    at: 0,
    by: 'ana',
    taskId: 't',
    runId: 'run-1',
    agent: 'Claude',
    title: 'Make it dark',
    layers: 2,
    key: runSnapshotKey('run-1')
  }
  return { store, hero, pricing, entry }
}

let open: ReturnType<typeof createEditorStore> | null = null
afterEach(() => {
  if (open) closeFileHistory(open)
  open = null
})

describe('the version history', () => {
  test('keeps the document as a run left it, on this device', async () => {
    const { hero } = await ranAndKept()
    const kept = await runSnapshot('run-1')
    expect(kept?.nodes[hero.id]).toBeDefined()
    expect(await runSnapshot('run-elsewhere')).toBeNull()
  })

  test('shows an entry read-only in place of the document, and back', async () => {
    const { store, hero, entry } = await ranAndKept()
    open = store
    openFileHistory(store)
    expect(isFileHistoryOpen(store)).toBe(true)
    expect(store.state.hostRestrictions.readOnly).toBe(true)

    await showEntry(store, entry)
    const shown = shownHistoryStore(store)
    expect(shown).not.toBe(store)
    expect(shown.graph.getNode(hero.id)?.name).toBe('Hero dark')
    expect(shown.state.hostRestrictions.readOnly).toBe(true)
    expect(fileHistoryOf(shown)?.store).toBe(store)

    closeFileHistory(shown)
    open = null
    expect(shownHistoryStore(store)).toBe(store)
    expect(store.state.hostRestrictions.readOnly).toBe(false)
  })

  test('Restore this layer brings one layer back as one undo step', async () => {
    const { store, hero, pricing, entry } = await ranAndKept()
    open = store
    openFileHistory(store)
    await showEntry(store, entry)
    const shown = shownHistoryStore(store)

    const result = restoreLayer(shown, hero.id, 'Restored Hero')
    expect(result.refusal).toBeNull()
    expect(store.graph.getNode(hero.id)?.name).toBe('Hero dark')
    expect(store.graph.getNode(pricing.id)?.name).toBe('Pricing later')
    // Still viewing the entry, and the document still read-only around the step.
    expect(store.state.hostRestrictions.readOnly).toBe(true)
    expect(store.undo.undoLabel).toBe('Restored Hero')
  })

  test('Restore brings back the whole version as one undo step', async () => {
    const { store, hero, pricing, entry } = await ranAndKept()
    open = store
    openFileHistory(store)
    await showEntry(store, entry)

    expect(await restoreShown(shownHistoryStore(store), 'Restored Claude · 2 layers')).toEqual({
      restored: true
    })
    open = null
    expect(isFileHistoryOpen(store)).toBe(false)
    expect(store.graph.getNode(hero.id)?.name).toBe('Hero dark')
    expect(store.graph.getNode(pricing.id)?.name).toBe('Pricing dark')
    expect(store.undo.undoLabel).toBe('Restored Claude · 2 layers')
    store.undoAction()
    expect(store.graph.getNode(hero.id)?.name).toBe('Hero later')
  })

  test('a version the same as now has nothing to restore', () => {
    const store = createEditorStore()
    const now = versionsEngine.snapshot(store.graph)
    expect(restoreDocument(store, now, 'Restored')).toEqual({ restored: false, reason: 'nothing' })
  })
})
