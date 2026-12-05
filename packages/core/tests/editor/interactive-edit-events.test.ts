import { expect, test } from 'bun:test'

import { createEditor } from '@onnich/core'

// A live edit's start and end go out with the layers it edits.
test('a node preview announces its live edit with its layers, and its end once', () => {
  const editor = createEditor()
  try {
    const page = editor.state.currentPageId
    const a = editor.graph.createNode('RECTANGLE', page, { width: 10, height: 10 })
    const b = editor.graph.createNode('RECTANGLE', page, { width: 10, height: 10 })
    const log: string[] = []
    const began: Array<ReadonlySet<string>> = []
    editor.onEditorEvent('interactive-edit:began', (ids) => {
      began.push(ids)
      log.push('began')
    })
    editor.onEditorEvent('interactive-edit:ended', (ids) => log.push(`ended ${[...ids].join(',')}`))
    const preview = editor.beginNodePreview('Move')
    preview.update(a.id, { x: 20 })
    preview.update(b.id, { x: 30 })
    expect(editor.isInteractiveEditing()).toBe(true)
    expect(began.map((ids) => [...ids])).toEqual([[a.id, b.id]])
    preview.commit()
    expect(editor.isInteractiveEditing()).toBe(false)
    expect(log).toEqual(['began', `ended ${a.id},${b.id}`])
    const end = editor.beginInteractiveEdit()
    end()
    end()
    expect(log.slice(2)).toEqual(['began', 'ended '])
  } finally {
    editor.dispose()
  }
})
