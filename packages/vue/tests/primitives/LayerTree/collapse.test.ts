import { afterEach, describe, expect, test } from 'bun:test'

import { effectScope, shallowReactive } from 'vue'

import { createDefaultEditorState, createEditor, type Editor } from '@open-pencil/core'
import { SceneGraph } from '@open-pencil/scene-graph'

import { collapseAllLayers } from '#vue/editor/events/layers'
import { useLayerTreeRows } from '#vue/primitives/LayerTree/rows'

let editor: Editor
let stop: (() => void) | undefined

afterEach(() => {
  stop?.()
  editor.dispose()
})

function mountRows() {
  const graph = new SceneGraph()
  editor = createEditor({
    graph,
    state: shallowReactive(createDefaultEditorState(graph.getPages()[0].id))
  })
  const scope = effectScope()
  const rows = scope.run(() => useLayerTreeRows(editor))
  if (!rows) throw new Error('Expected the layer rows')
  stop = () => scope.stop()
  return rows
}

describe('Collapse layers', () => {
  test('closes every open row, nested ones too', async () => {
    const rows = mountRows()
    const page = editor.state.currentPageId
    const outer = editor.graph.createNode('FRAME', page, { name: 'Outer' })
    const inner = editor.graph.createNode('FRAME', outer.id, { name: 'Inner' })
    const leaf = editor.graph.createNode('RECTANGLE', inner.id, { name: 'Leaf' })
    const other = editor.graph.createNode('FRAME', page, { name: 'Other' })
    editor.graph.createNode('RECTANGLE', other.id)
    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })
    rows.expandNode(outer.id)
    rows.expandNode(inner.id)
    rows.expandNode(other.id)
    expect(rows.visibleRows.value.some((row) => row.node.id === leaf.id)).toBe(true)

    collapseAllLayers(editor)

    expect(rows.expanded.value).toEqual([])
    expect(rows.visibleRows.value.map((row) => row.node.id).sort()).toEqual(
      [outer.id, other.id].sort()
    )
  })

  test('a tree that is gone no longer listens', () => {
    const rows = mountRows()
    const frame = editor.graph.createNode('FRAME', editor.state.currentPageId)
    editor.graph.createNode('RECTANGLE', frame.id)
    rows.expandNode(frame.id)
    stop?.()
    stop = undefined
    collapseAllLayers(editor)
    expect(rows.expanded.value).toEqual([frame.id])
  })
})
