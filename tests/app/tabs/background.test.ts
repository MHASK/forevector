import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, test, vi } from 'bun:test'

import * as figModule from '@open-pencil/core/io/formats/fig'
import * as layoutModule from '@open-pencil/core/layout'
import { SceneGraph } from '@open-pencil/scene-graph'

import { getActiveEditorStore } from '@/app/editor/active-store'
import { toast } from '@/app/shell/ui'
import {
  createDocumentTabWith,
  createHomeTab,
  createTab,
  getActiveStore,
  getActiveTabId,
  getTabById,
  getTabForStore,
  onTabDocumentShown,
  openFileInNewTab,
  openNewFileTab,
  openStorageDocumentInNewTab,
  switchTab,
  tabCount,
  type Tab
} from '@/app/tabs'

function setupGlobals() {
  Reflect.defineProperty(globalThis, 'window', {
    value: {
      innerWidth: 1024,
      innerHeight: 768,
      requestAnimationFrame: (callback: FrameRequestCallback) => {
        callback(0)
        return 0
      },
      cancelAnimationFrame: vi.fn(),
      openPencil: {},
      location: { href: 'http://localhost/' },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    },
    configurable: true,
    writable: true
  })
  Reflect.defineProperty(globalThis, 'document', {
    value: { fonts: { add: vi.fn(), ready: Promise.resolve() } },
    configurable: true,
    writable: true
  })
  globalThis.requestAnimationFrame = window.requestAnimationFrame
  globalThis.cancelAnimationFrame = window.cancelAnimationFrame
}

/** Shows a tab's front store as a canvas would: acknowledges what waits to be presented. */
function presentFrontTab(): void {
  const store = getActiveStore()
  if (store.state.preparation?.phase === 'preparing-render') {
    store.preparationController.acknowledgePresentation(store.state)
  }
}

/** Fails instead of hanging when an open waits for a canvas a background tab does not have. */
async function withinTime<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The open waited for a canvas')), 1000)
  })
  try {
    return await Promise.race([promise, timeout])
  } finally {
    clearTimeout(timer)
  }
}

function graphWithPages(...names: string[]): SceneGraph {
  const graph = new SceneGraph()
  for (const name of names) graph.addPage(name)
  return graph
}

describe('tabs opened behind the tab in front', () => {
  let home: Tab

  beforeEach(() => {
    setupGlobals()
    vi.spyOn(layoutModule, 'computeAllLayouts').mockReturnValue(undefined)
    vi.spyOn(figModule, 'readFigFile').mockImplementation(async () => new SceneGraph())
    home = createHomeTab()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    toast.toasts.value = []
    Reflect.deleteProperty(globalThis, 'window')
    Reflect.deleteProperty(globalThis, 'document')
    Reflect.deleteProperty(globalThis, 'requestAnimationFrame')
    Reflect.deleteProperty(globalThis, 'cancelAnimationFrame')
  })

  test('a tab created behind leaves the tab in front and the active editor', () => {
    const count = tabCount()

    const tab = createTab(undefined, undefined, { activate: false })

    expect(tabCount()).toBe(count + 1)
    expect(getTabById(tab.id)).toBe(tab)
    expect(getActiveTabId()).toBe(home.id)
    expect(getActiveEditorStore()).toBe(home.store)
  })

  test('a document made behind does not take the New file tab’s place', async () => {
    const picker = openNewFileTab()

    const tab = await createDocumentTabWith('design', () => Promise.resolve(), {
      activate: false
    })

    expect(getTabById(picker.id)).toBe(picker)
    expect(getTabById(tab.id)).toBe(tab)
    expect(getActiveTabId()).toBe(picker.id)
  })

  test('a file opens behind without a canvas, on its page, and Home stays in front', async () => {
    const graph = graphWithPages('Cover', 'Screens')
    ;(figModule.readFigFile as ReturnType<typeof vi.fn>).mockResolvedValueOnce(graph)
    const count = tabCount()

    const store = await withinTime(
      openFileInNewTab(new File([], 'behind.fig'), { path: '/tmp/behind.fig', activate: false })
    )

    expect(tabCount()).toBe(count + 1)
    expect(getActiveTabId()).toBe(home.id)
    expect(getActiveEditorStore()).toBe(home.store)
    expect(getTabForStore(store)?.kind).toBe('document')
    expect(store.state.documentName).toBe('behind')
    expect(store.state.preparation).toBeNull()
    expect(store.getSourceIdentity().path).toBe('/tmp/behind.fig')
    expect(store.state.currentPageId).toBe(store.graph.getPages()[0]?.id)
  })

  test('opening behind never takes over an untouched design in front', async () => {
    const untouched = createTab()
    const count = tabCount()

    const store = await withinTime(
      openFileInNewTab(new File([], 'other.fig'), { path: '/tmp/other.fig', activate: false })
    )

    expect(tabCount()).toBe(count + 1)
    expect(store).not.toBe(untouched.store)
    expect(getActiveTabId()).toBe(untouched.id)
  })

  test('a file already open stays where it is when opened behind', async () => {
    const opening = openFileInNewTab(new File([], 'open.fig'), { path: '/tmp/open.fig' })
    const timer = setInterval(presentFrontTab, 0)
    const opened = await withinTime(opening).finally(() => clearInterval(timer))
    switchTab(home.id)
    const count = tabCount()

    const again = await withinTime(
      openFileInNewTab(new File([], 'open.fig'), { path: '/tmp/open.fig', activate: false })
    )

    expect(again).toBe(opened)
    expect(tabCount()).toBe(count)
    expect(getActiveTabId()).toBe(home.id)
    expect(figModule.readFigFile).toHaveBeenCalledTimes(1)
  })

  test('a file opened behind is placed in view once a canvas first shows it', async () => {
    const store = await withinTime(
      openFileInNewTab(new File([], 'placed.fig'), { path: '/tmp/placed.fig', activate: false })
    )
    const fit = vi.spyOn(store, 'fitCurrentPageToViewport').mockResolvedValue(undefined)
    const shown: unknown[] = []
    const { off } = onTabDocumentShown((editor) => shown.push(editor))

    await Promise.resolve()
    expect(fit).not.toHaveBeenCalled()

    store.markCanvasReady()
    await store.canvasReady
    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })
    off()

    expect(fit).toHaveBeenCalledTimes(1)
    expect(shown).toEqual([store])
  })

  test('a stored document opens behind, and stays behind when opened again', async () => {
    const location = { providerId: 'background-test', profileId: 'default' }
    const document = {
      id: 'stored-behind',
      name: 'Stored',
      updatedAt: new Date(0).toISOString(),
      revision: null
    }
    const count = tabCount()

    const store = await withinTime(
      openStorageDocumentInNewTab(document, location, { activate: false })
    )

    expect(tabCount()).toBe(count + 1)
    expect(getActiveTabId()).toBe(home.id)
    expect(store.getStorageBinding()?.documentId).toBe('stored-behind')

    const again = await withinTime(
      openStorageDocumentInNewTab(document, location, { activate: false })
    )
    expect(again).toBe(store)
    expect(tabCount()).toBe(count + 1)
    expect(getActiveTabId()).toBe(home.id)
  })
})
