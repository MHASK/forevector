import { describe, expect, test } from 'bun:test'

import { createEditor, type VideoReader } from '@open-pencil/core'
import { computeImageHash } from '@open-pencil/scene-graph/images'

function svgFile(name = 'mark.svg', width = 40, height = 20) {
  return new File(
    [
      `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="#f00"/></svg>`
    ],
    name,
    { type: 'image/svg+xml' }
  )
}

describe('dropped file placement', () => {
  test('places files in order with one selection and undo entry', async () => {
    const editor = createEditor()

    await editor.placeFiles([svgFile(), svgFile('symbol.svg', 20, 10)], 200, 100)

    const roots = editor.graph.getChildren(editor.state.currentPageId)
    expect(roots.map((node) => node.name)).toEqual(['mark', 'symbol'])
    expect(roots.map((node) => node.x)).toEqual([160, 220])
    expect([...editor.state.selectedIds]).toEqual(roots.map((node) => node.id))
    expect(editor.undo.undoLabel).toBe('Place files')

    editor.undoAction()
    expect(editor.graph.getChildren(editor.state.currentPageId)).toHaveLength(0)
    expect(editor.state.selectedIds.size).toBe(0)

    editor.redoAction()
    expect(editor.graph.getChildren(editor.state.currentPageId)).toHaveLength(2)
    expect(editor.state.selectedIds.size).toBe(2)
  })

  test('reads every file before mutating the graph', async () => {
    const editor = createEditor()
    const unreadable = {
      name: 'broken.svg',
      type: 'image/svg+xml',
      text: () => Promise.reject(new Error('read failed'))
    } as File

    await expect(editor.placeFiles([svgFile(), unreadable], 200, 100)).rejects.toThrow(
      'read failed'
    )
    expect(editor.graph.getChildren(editor.state.currentPageId)).toHaveLength(0)
    expect(editor.undo.canUndo).toBe(false)
  })

  test('accepts an SVG filename when the drag source omits its MIME type', async () => {
    const editor = createEditor()
    const file = new File(
      ['<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"/></svg>'],
      'fallback.SVG'
    )

    await editor.placeFiles([file], 50, 50)

    const frame = editor.graph.getChildren(editor.state.currentPageId)[0]
    expect(frame.name).toBe('fallback')
    expect(frame.type).toBe('FRAME')
  })
})

// Forevector: video clips become rectangles with a video fill, as Figma places them.
describe('placing video clips', () => {
  const clip = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70])
  const poster = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const reader: VideoReader = {
    read: async () => ({ width: 640, height: 360, duration: 2, poster })
  }

  test('places a clip at its size, filled with the clip and its first frame', async () => {
    const editor = createEditor({ videoReader: reader })

    await editor.placeFiles([new File([clip], 'film.mp4', { type: 'video/mp4' })], 400, 300)

    const [layer] = editor.graph.getChildren(editor.state.currentPageId)
    expect(layer).toMatchObject({ type: 'RECTANGLE', name: 'film', width: 640, height: 360 })
    expect(layer.x).toBe(80)
    expect(layer.fills).toEqual([
      expect.objectContaining({
        type: 'VIDEO',
        videoHash: computeImageHash(clip),
        imageHash: computeImageHash(poster),
        imageScaleMode: 'FILL'
      })
    ])
    expect(editor.graph.images.get(computeImageHash(clip))).toEqual(clip)
    expect(editor.graph.images.get(computeImageHash(poster))).toEqual(poster)
    expect([...editor.state.selectedIds]).toEqual([layer.id])
  })

  test('takes a clip whose drag source omits its type, by its extension', async () => {
    const editor = createEditor({ videoReader: reader })
    await editor.placeFiles([new File([clip], 'take.MOV')], 0, 0)
    expect(editor.graph.getChildren(editor.state.currentPageId)[0]?.fills[0]?.type).toBe('VIDEO')
  })

  test('leaves clips out without a reader, or when the reader refuses them', async () => {
    const bare = createEditor()
    await bare.placeFiles([new File([clip], 'film.mp4', { type: 'video/mp4' })], 0, 0)
    expect(bare.graph.getChildren(bare.state.currentPageId)).toHaveLength(0)

    const refusing = createEditor({ videoReader: { read: async () => null } })
    await refusing.placeFiles([new File([clip], 'film.mp4', { type: 'video/mp4' })], 0, 0)
    expect(refusing.graph.getChildren(refusing.state.currentPageId)).toHaveLength(0)
  })
})
