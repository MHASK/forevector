import 'fake-indexeddb/auto'
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'bun:test'

import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { SceneGraph } from '@open-pencil/scene-graph'
import { asDouble } from '@open-pencil/test-support/doubles'

import * as saveTargets from '@/app/document/io/save/targets'
import { createEditorStore, type EditorStore } from '@/app/editor/session'
import { startBranches } from '@/app/forevector/versions/app'
import { onDocumentPlaced, savePlacing } from '@/app/forevector/versions/app/placed'
import { branchShownIn, forgetTab, showBranchIn } from '@/app/forevector/versions/app/tabs'
import { setWorkStore } from '@/app/forevector/work/use'
import * as storageSync from '@/app/storage/sync/persist'
import { closeTab, createTab, type Tab } from '@/app/tabs'

import { work } from './seed'

const TEAM = { providerId: 'cloud', containerId: 'team' }

/** A file the browser gives Save As, which takes what is written to it. */
function chosenFile(name = 'Onboarding.fig') {
  const written: Uint8Array[] = []
  const handle = asDouble<FileSystemFileHandle>({
    kind: 'file',
    name,
    getFile: async () => new File([], name, { lastModified: 0 }),
    createWritable: async () =>
      new WritableStream<Uint8Array>({ write: (chunk) => void written.push(chunk) })
  })
  return { handle, written }
}

/** An edit as the editor's actions make one: a recorded step. */
function edit(store: EditorStore) {
  store.recordEdit({ label: 'Add rectangle' }, () => {
    store.graph.createNode('RECTANGLE', store.state.currentPageId, { name: 'Edit', width: 10 })
  })
}

beforeAll(async () => {
  await initCodec()
})

let heard: EditorStore[] = []
let stopHearing = () => undefined as unknown
beforeEach(() => {
  heard = []
  stopHearing = onDocumentPlaced((store) => heard.push(store)).off
})
afterEach(() => {
  stopHearing()
  vi.restoreAllMocks()
})

// A save that gives a document a place of its own says so; branches arm on it (`placed.ts`).
describe('a save that gives the document a place of its own', () => {
  let store: EditorStore
  afterEach(() => store.dispose())

  test('is a draft’s Save As to a file, said once, and not a later save in place', async () => {
    store = createEditorStore(new SceneGraph())
    const { handle } = chosenFile()
    vi.spyOn(saveTargets, 'chooseBrowserFigSaveHandle').mockResolvedValue(handle)

    expect(await savePlacing(store, () => store.saveFigFileAs())).toBe(true)
    expect(heard).toEqual([store])

    store.markDocumentChanged()
    expect(await savePlacing(store, () => store.saveFigFile())).toBe(true)
    expect(heard).toEqual([store])
  })

  test('is not a Save As the person cancels', async () => {
    store = createEditorStore(new SceneGraph())
    vi.spyOn(saveTargets, 'chooseBrowserFigSaveHandle').mockResolvedValue(null)
    const prompt = vi.fn(() => null)
    Reflect.defineProperty(globalThis, 'prompt', { value: prompt, configurable: true })
    try {
      expect(await savePlacing(store, () => store.saveFigFileAs())).toBe(false)
    } finally {
      Reflect.deleteProperty(globalThis, 'prompt')
    }
    expect(prompt).toHaveBeenCalled()
    expect(heard).toEqual([])
  })

  test('is a new document saved to a Cloud workspace', async () => {
    store = createEditorStore(new SceneGraph())
    vi.spyOn(storageSync, 'persistStorageCanvasLocally').mockResolvedValue({ revision: 1 })

    expect(await savePlacing(store, () => store.saveFigFileToStorage(TEAM))).toBe(true)
    expect(store.getStorageBinding()).toMatchObject(TEAM)
    expect(heard).toEqual([store])
  })

  test('is not a save to storage that fails', async () => {
    store = createEditorStore(new SceneGraph())
    vi.spyOn(storageSync, 'persistStorageCanvasLocally').mockRejectedValue(new Error('Offline'))

    await expect(savePlacing(store, () => store.saveFigFileToStorage(TEAM))).rejects.toThrow(
      'Offline'
    )
    expect(heard).toEqual([])
  })
})

// A new document is a draft, which nothing branches; once saved somewhere of its own, its next
// edit branches as one opened from there would, rather than going straight to that place.
describe('branches, once a save gives a tab’s document a place of its own', () => {
  let stop: () => void = () => undefined
  let tab: Tab
  beforeEach(() => {
    // The browser file the test hands Save As is no real handle, which recents cannot keep.
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    setWorkStore(work().store)
    stop = startBranches()
    tab = createTab()
  })
  afterEach(async () => {
    stop()
    forgetTab(tab.store)
    await closeTab(tab.id, 'discard')
  })

  test('leave a draft’s edits where they are', () => {
    edit(tab.store)
    expect(tab.store.hasWritableSource()).toBe(false)
    expect(tab.store.state.autosaveEnabled).toBe(false)
  })

  test('take the first edit after a draft’s Save As off the file at once', async () => {
    const { handle } = chosenFile()
    vi.spyOn(saveTargets, 'chooseBrowserFigSaveHandle').mockResolvedValue(handle)
    edit(tab.store)
    expect(await savePlacing(tab.store, () => tab.store.saveFigFileAs())).toBe(true)
    expect(tab.store.getDocumentFileHandle()).toBe(handle)

    edit(tab.store)
    expect(tab.store.getDocumentFileHandle()).toBeNull()
    expect(tab.store.hasWritableSource()).toBe(true)
    expect(tab.store.state.autosaveEnabled).toBe(true)
  })

  test('take the first edit to a new Cloud document off its storage at once', async () => {
    vi.spyOn(storageSync, 'persistStorageCanvasLocally').mockResolvedValue({ revision: 1 })
    expect(await savePlacing(tab.store, () => tab.store.saveFigFileToStorage(TEAM))).toBe(true)

    edit(tab.store)
    expect(tab.store.getStorageBinding()).toBeNull()
    expect(tab.store.hasWritableSource()).toBe(true)
  })

  test('take a branch’s tab saved to a new file for that file, not the branch', async () => {
    showBranchIn(tab.store, 'branch-1')
    const { handle } = chosenFile('Copy.fig')
    vi.spyOn(saveTargets, 'chooseBrowserFigSaveHandle').mockResolvedValue(handle)
    expect(await savePlacing(tab.store, () => tab.store.saveFigFileAs())).toBe(true)

    expect(branchShownIn(tab.store)).toBeNull()
    edit(tab.store)
    expect(tab.store.getDocumentFileHandle()).toBeNull()
  })
})
