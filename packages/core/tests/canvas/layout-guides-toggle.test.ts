import { describe, expect, mock, test } from 'bun:test'

import type { SceneNode } from '@open-pencil/scene-graph'
import { createDefaultNode } from '@open-pencil/scene-graph/node-defaults'

import { drawLayoutGrids, setLayoutGuidesShown } from '#core/canvas/layout-grids'

import { createMockCanvas, createMockRenderer, mockCalls } from './effects/helpers'
import { asCanvas } from './helpers'

function frameWithColumns(): SceneNode {
  const node = createDefaultNode(() => 'frame', 'FRAME', { width: 240, height: 160 })
  node.source.fig.rawNodeFields = {
    layoutGrids: [
      {
        pattern: 'COLUMNS',
        visible: true,
        color: { r: 1, g: 0, b: 0, a: 0.1 },
        sectionSize: 48,
        gutterSize: 16,
        alignment: 'MIN',
        count: 4,
        offset: 16
      }
    ]
  }
  return node
}

describe('View › Layout guides', () => {
  test('hidden, a frame’s guides are not drawn; shown again, they are', () => {
    const invalidateAllPictures = mock(() => undefined)
    const r = createMockRenderer({ invalidateAllPictures })
    const node = frameWithColumns()

    setLayoutGuidesShown(r, false)
    const hidden = createMockCanvas()
    drawLayoutGrids(r, asCanvas(hidden), node)
    expect(mockCalls(hidden.drawRect)).toHaveLength(0)

    setLayoutGuidesShown(r, true)
    const shown = createMockCanvas()
    drawLayoutGrids(r, asCanvas(shown), node)
    expect(mockCalls(shown.drawRect)).toHaveLength(4)
  })

  test('the recorded pictures are recorded again only when the setting changes', () => {
    const invalidateAllPictures = mock(() => undefined)
    const r = createMockRenderer({ invalidateAllPictures })
    setLayoutGuidesShown(r, true)
    expect(invalidateAllPictures).toHaveBeenCalledTimes(0)
    setLayoutGuidesShown(r, false)
    setLayoutGuidesShown(r, false)
    expect(invalidateAllPictures).toHaveBeenCalledTimes(1)
    setLayoutGuidesShown(r, true)
    expect(invalidateAllPictures).toHaveBeenCalledTimes(2)
  })
})
