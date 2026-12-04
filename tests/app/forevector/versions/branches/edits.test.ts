import { afterEach, describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createEditorStore, type EditorStore } from '@/app/editor/session'
import { onFirstLocalEdit, type BeforeEdit } from '@/app/forevector/versions/app/edits'

const tabs: EditorStore[] = []

afterEach(() => {
  for (const tab of tabs.splice(0)) tab.dispose()
})

function watched() {
  const tab = createEditorStore(new SceneGraph())
  tabs.push(tab)
  const id = tab.graph.createNode('RECTANGLE', tab.state.currentPageId, {
    name: 'Card',
    width: 100
  }).id
  const seen: BeforeEdit[] = []
  const stop = onFirstLocalEdit(tab, (before) => seen.push(before))
  return { tab, id, seen, stop }
}

describe('the first local edit', () => {
  test('is seen once, with the document as it was before it', () => {
    const { tab, id, seen } = watched()
    tab.recordEdit({ label: 'Resize' }, () => tab.graph.updateNode(id, { width: 240 }))
    tab.recordEdit({ label: 'Resize' }, () => tab.graph.updateNode(id, { width: 320 }))

    expect(seen).toHaveLength(1)
    const before = expectDefined(seen[0])
    expect(before.graph.getNode(id)?.width).toBe(100)
    expect(tab.graph.getNode(id)?.width).toBe(320)
    expect(before.pending).toBe(false)
  })

  test('counts undo as the person’s', () => {
    const { tab, id, seen, stop } = watched()
    stop()
    tab.recordEdit({ label: 'Resize' }, () => tab.graph.updateNode(id, { width: 240 }))
    const again = onFirstLocalEdit(tab, (before) => seen.push(before))
    tab.undoAction()
    again()
    expect(seen.map((before) => before.graph.getNode(id)?.width)).toEqual([240])
  })

  test('is not a collaborator’s change, nor layout', () => {
    const { tab, id, seen } = watched()
    tab.graph.applyPeerChangesDuring(() => tab.graph.updateNode(id, { width: 50 }))
    expect(seen).toEqual([])
  })
})
