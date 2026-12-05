import { describe, expect, test } from 'bun:test'

import { createEditor } from '@onnich/core'

import { createRecoveryCover } from '@/app/document/recovery/cover'

/** A document whose first page is its cover, with a second page to edit elsewhere. */
function documentWithCover() {
  const editor = createEditor()
  const cover = editor.state.currentPageId
  const other = editor.graph.addPage('Second').id
  const card = editor.graph.createNode('FRAME', cover, { name: 'Card', width: 100, height: 50 })
  let drawn = 0
  const drawCover = createRecoveryCover(editor, () => Promise.resolve(new Uint8Array([++drawn])))
  return { editor, cover, other, card, drawCover, draws: () => drawn }
}

describe('a recovery copy cover', () => {
  test('is drawn once while the cover page stays as it was', async () => {
    const { editor, other, drawCover, draws } = documentWithCover()

    expect(await drawCover()).toEqual(new Uint8Array([1]))
    editor.graph.createNode('RECTANGLE', other, { name: 'Elsewhere' })
    expect(await drawCover()).toEqual(new Uint8Array([1]))

    expect(draws()).toBe(1)
    editor.dispose()
  })

  test('is drawn again once the cover page changes', async () => {
    const { editor, card, drawCover, draws } = documentWithCover()

    await drawCover()
    editor.graph.updateNode(card.id, { width: 140 })

    expect(await drawCover()).toEqual(new Uint8Array([2]))
    expect(draws()).toBe(2)
    editor.dispose()
  })

  test('is drawn again when the cover page changed while it was drawn', async () => {
    const editor = createEditor()
    const card = editor.graph.createNode('FRAME', editor.state.currentPageId, { width: 100 })
    let drawn = 0
    const drawCover = createRecoveryCover(editor, async () => {
      drawn++
      // The page changes while the cover is drawn over slices.
      if (drawn === 1) editor.graph.updateNode(card.id, { width: 140 })
      return new Uint8Array([drawn])
    })

    expect(await drawCover()).toEqual(new Uint8Array([1]))
    expect(await drawCover()).toEqual(new Uint8Array([2]))
    expect(await drawCover()).toEqual(new Uint8Array([2]))
    editor.dispose()
  })

  test('is drawn again until there is one to keep', async () => {
    const editor = createEditor()
    let canvas = false
    const drawCover = createRecoveryCover(editor, () =>
      Promise.resolve(canvas ? new Uint8Array([7]) : null)
    )

    expect(await drawCover()).toBeNull()
    canvas = true
    expect(await drawCover()).toEqual(new Uint8Array([7]))
    editor.dispose()
  })
})
