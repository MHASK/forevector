import { describe, expect, test } from 'bun:test'

import { computed, createApp, effectScope, shallowReactive } from 'vue'

import { createDefaultEditorState, createEditor } from '@onnich/core'
import { SceneGraph } from '@onnich/scene-graph'

import { createTypographyState } from '#vue/controls/typography/actions'
import { EDITOR_KEY } from '#vue/editor/context'
import { createSelectedNodeState } from '#vue/editor/selection-state/nodes'
import { equalComputed } from '#vue/internal/scene-computed/equal'

function setup() {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  const state = shallowReactive(createDefaultEditorState(page.id))
  const editor = createEditor({ graph, state })
  const text = graph.createNode('TEXT', page.id, { text: 'Type', fontSize: 24, width: 60 })
  editor.select([text.id])
  return { editor, text }
}

describe('typing into a selected text layer', () => {
  test('keeps the copy of the layer and updates only what reads a changed property', () => {
    const { editor, text } = setup()
    const selection = createSelectedNodeState(editor)
    try {
      const calls = { text: 0, fontSize: 0 }
      const typed = computed(() => {
        calls.text++
        return selection.node.value?.text
      })
      const size = computed(() => {
        calls.fontSize++
        return selection.node.value?.fontSize
      })
      const copy = selection.node.value
      const copies = selection.nodes.value
      expect([typed.value, size.value]).toEqual(['Type', 24])

      editor.updateNode(text.id, { text: 'Typed', width: 72 })
      expect(typed.value).toBe('Typed')
      expect(size.value).toBe(24)
      expect(selection.node.value).toBe(copy)
      expect(selection.nodes.value).toBe(copies)
      expect(selection.node.value?.width).toBe(72)
      expect(calls).toEqual({ text: 2, fontSize: 1 })

      editor.updateNode(text.id, { fontSize: 30 })
      expect(size.value).toBe(30)
      expect(calls).toEqual({ text: 2, fontSize: 2 })
      // The copy never holds the graph's own objects.
      expect(selection.node.value).not.toBe(editor.graph.getNode(text.id))
    } finally {
      selection.dispose()
      editor.dispose()
    }
  })

  test('typography keeps its layers while their text changes', () => {
    const { editor, text } = setup()
    const app = createApp({ render: () => null })
    app.provide(EDITOR_KEY, editor)
    const scope = effectScope()
    try {
      const state = app.runWithContext(() => scope.run(() => createTypographyState(editor)))
      if (!state) throw new Error('Missing typography state')
      let sizeReads = 0
      const size = computed(() => {
        sizeReads++
        return state.fontSize.value
      })
      const nodes = state.nodes.value
      expect(size.value).toBe(24)

      editor.updateNode(text.id, { text: 'Typed' })
      expect(state.nodes.value).toBe(nodes)
      expect(size.value).toBe(24)
      expect(sizeReads).toBe(1)

      editor.updateNode(text.id, { fontSize: 30 })
      expect(size.value).toBe(30)
    } finally {
      scope.stop()
      editor.dispose()
    }
  })
})

describe('updating the copies of many selected layers', () => {
  test('a move of some selected layers updates their copies, and only theirs', () => {
    const { editor, text } = setup()
    const page = editor.state.currentPageId
    const rects = [10, 20, 30].map((x) => editor.graph.createNode('RECTANGLE', page, { x }))
    editor.select([text.id, ...rects.map((rect) => rect.id)])
    const selection = createSelectedNodeState(editor)
    try {
      const copies = selection.nodes.value
      let textReads = 0
      const typed = computed(() => {
        textReads++
        return copies[0].text
      })
      expect(typed.value).toBe('Type')
      editor.updateNode(rects[0].id, { x: 15 })
      editor.updateNode(rects[2].id, { x: 35, y: 5 })
      expect(selection.nodes.value).toBe(copies)
      expect(copies.map((copy) => [copy.x, copy.y])).toEqual([
        [0, 0],
        [15, 0],
        [20, 0],
        [35, 5]
      ])
      expect(typed.value).toBe('Type')
      expect(textReads).toBe(1)
      // Selecting the same layers again keeps their copies.
      editor.select([text.id, ...rects.map((rect) => rect.id)])
      expect(selection.nodes.value).toBe(copies)
    } finally {
      selection.dispose()
      editor.dispose()
    }
  })

  test('reading the one selected layer of many copies none of them', () => {
    const { editor, text } = setup()
    const page = editor.state.currentPageId
    const rect = editor.graph.createNode('RECTANGLE', page, { x: 10 })
    editor.select([text.id, rect.id])
    const selection = createSelectedNodeState(editor)
    const clone = globalThis.structuredClone
    let copied = 0
    globalThis.structuredClone = (value, options) => {
      copied++
      return clone(value, options)
    }
    try {
      expect(selection.node.value).toBeNull()
      expect(copied).toBe(0)
      editor.select([rect.id])
      expect(selection.node.value?.x).toBe(10)
    } finally {
      globalThis.structuredClone = clone
      selection.dispose()
      editor.dispose()
    }
  })

  test('a commit after a preview still waiting for its frame shows the commit', () => {
    const { editor, text } = setup()
    const frames: FrameRequestCallback[] = []
    const previous = globalThis.requestAnimationFrame
    globalThis.requestAnimationFrame = (callback) => frames.push(callback)
    const selection = createSelectedNodeState(editor)
    try {
      expect(selection.node.value?.x).toBe(0)
      editor.graph.updateNodePreview(text.id, { x: 80, y: 8 })
      editor.updateNode(text.id, { x: 40 })
      expect(selection.node.value?.x).toBe(40)
      for (const frame of frames.splice(0)) frame(0)
      expect(selection.node.value?.x).toBe(40)
      expect(selection.node.value?.y).toBe(8)
    } finally {
      globalThis.requestAnimationFrame = previous
      selection.dispose()
      editor.dispose()
    }
  })
})

describe('equalComputed', () => {
  test('keeps its value while a new one equals it', () => {
    const { editor, text } = setup()
    try {
      const names = equalComputed(() => {
        void editor.state.sceneVersion
        return editor.graph.getNode(text.id)?.fontSize === 24 ? ['a', 'b'] : ['c']
      })
      const first = names.value
      editor.updateNode(text.id, { text: 'Typed' })
      expect(names.value).toBe(first)
      editor.updateNode(text.id, { fontSize: 30 })
      expect(names.value).toEqual(['c'])
    } finally {
      editor.dispose()
    }
  })
})
