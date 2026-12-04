import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, test, vi } from 'bun:test'

import * as figModule from '@open-pencil/core/io/formats/fig'
import * as layoutModule from '@open-pencil/core/layout'
import { SceneGraph } from '@open-pencil/scene-graph'

import type { EditorStore } from '@/app/editor/session'
import { onTabDocumentIn } from '@/app/forevector/versions/app/document-in'
import { createHomeTab, getActiveTabId, onTabDocumentShown, openFileInNewTab } from '@/app/tabs'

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

// An agent opens a file behind the person's tab and edits it before anyone shows it: the
// auto-branch armed only once the tab was drawn, so those edits went straight to the file.
describe('a file opened behind the tab in front', () => {
  beforeEach(() => {
    setupGlobals()
    vi.spyOn(layoutModule, 'computeAllLayouts').mockReturnValue(undefined)
    vi.spyOn(figModule, 'readFigFile').mockImplementation(async () => {
      const graph = new SceneGraph()
      graph.addPage('Screens')
      return graph
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    Reflect.deleteProperty(globalThis, 'window')
    Reflect.deleteProperty(globalThis, 'document')
    Reflect.deleteProperty(globalThis, 'requestAnimationFrame')
    Reflect.deleteProperty(globalThis, 'cancelAnimationFrame')
  })

  test('is in, for branches to arm, before any canvas draws it', async () => {
    const home = createHomeTab()
    const came: EditorStore[] = []
    const drawn: EditorStore[] = []
    const stopIn = onTabDocumentIn((store) => came.push(store))
    const stopShown = onTabDocumentShown((store) => drawn.push(store))

    // A path no other suite opens: a tab still open on the same path takes the open instead.
    const store = await openFileInNewTab(new File([], 'branch-behind.fig'), {
      path: '/tmp/branch-behind.fig',
      activate: false
    })
    stopIn.off()
    stopShown.off()

    expect(getActiveTabId()).toBe(home.id)
    // Mapped first: a failing diff of an EditorStore walks the whole store.
    const which = (stores: EditorStore[]) =>
      stores.map((other) => (other === store ? 'opened' : 'another'))
    expect(which(came)).toEqual(['opened'])
    expect(which(drawn)).toEqual([])
    expect(store.getSourceIdentity().path).toBe('/tmp/branch-behind.fig')
  })
})
