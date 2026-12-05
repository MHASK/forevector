import { beforeAll, describe, expect, spyOn, test } from 'bun:test'

import {
  color,
  idleRenderer,
  pixelAt,
  renderUntilSettled,
  stillController
} from '#core-tests/canvas/renderer/tiles/helpers'

import { getCanvasKit } from '@onnich/core/canvaskit'
import { SceneGraph } from '@onnich/scene-graph'
import { expectDefined } from '@onnich/test-support/assert'

let ck: Awaited<ReturnType<typeof getCanvasKit>>

beforeAll(async () => {
  ck = await getCanvasKit()
})

const GREY = [230, 230, 230, 255]
const BLUE = [51, 102, 204, 255]
const RED = [204, 51, 51, 255]

/**
 * A grey frame of four columns, each of ten blue squares, held by a drag: as an auto layout
 * frame being resized, it changes size, a column moves, and a square in another turns red.
 */
function heldColumns() {
  const graph = new SceneGraph()
  const page = expectDefined(graph.getPages()[0], 'page')
  const frame = graph.createNode('FRAME', page.id, {
    width: 500,
    height: 260,
    fills: color(0.9, 0.9, 0.9)
  })
  const columns = [0, 1, 2, 3].map((column) => {
    const node = graph.createNode('FRAME', frame.id, {
      x: 20 + column * 120,
      y: 10,
      width: 100,
      height: 240,
      fills: []
    })
    for (let row = 0; row < 10; row++) {
      graph.createNode('RECTANGLE', node.id, {
        y: row * 24,
        width: 100,
        height: 20,
        fills: color(0.2, 0.4, 0.8)
      })
    }
    return node
  })
  const { surface, renderer } = idleRenderer(ck, page.id)
  const controller = stillController()
  renderUntilSettled(controller, { renderer, graph })
  controller.liftLayers(new Set([frame.id]))
  let generation = 1
  const render = () => {
    controller.renderFrame(renderer, surface.getCanvas(), graph, generation, 0)
    return { ...controller.liftStats }
  }
  const change = (id: string, changes: Parameters<SceneGraph['updateNode']>[1]) => {
    graph.updateNode(id, changes)
    controller.invalidateNode(id, graph, Object.keys(changes))
    generation++
  }
  const dispose = () => {
    controller.destroy()
    renderer.destroy()
  }
  return { graph, renderer, surface, frame, columns, render, change, dispose }
}

describe('a lifted layer resized', () => {
  test('draws the parts of it left as they were from pictures, where they are now', () => {
    const held = heldColumns()
    try {
      held.render()
      held.render()
      const [, second, third] = held.columns
      const square = expectDefined(held.graph.getChildren(third.id)[2], 'square')
      held.change(held.frame.id, { width: 540 })
      held.change(second.id, { x: second.x + 30 })
      held.change(square.id, { fills: color(0.8, 0.2, 0.2) })
      const first = held.render()
      expect(first.drawnDirect).toBe(1)
      // Three columns whole, the second moved, and the third's nine squares left as they were.
      expect(first.pictured).toBe(12)
      const pixels = () => ({
        moved: pixelAt(ck, held.surface, 140 + 30 + 50, 20),
        left: pixelAt(ck, held.surface, 140 + 10, 20),
        turned: pixelAt(ck, held.surface, 260 + 50, 10 + 48 + 10),
        kept: pixelAt(ck, held.surface, 260 + 50, 10 + 10),
        grown: pixelAt(ck, held.surface, 520, 20)
      })
      const expected = { moved: BLUE, left: GREY, turned: RED, kept: BLUE, grown: GREY }
      expect(pixels()).toEqual(expected)
      // The next step of the resize draws the same parts from the same pictures.
      held.change(held.frame.id, { width: 560 })
      held.change(second.id, { x: second.x + 10 })
      const drawnBefore = held.renderer.drawCounts.nodes
      const next = held.render()
      expect(next.pictured - first.pictured).toBe(12)
      // The frame, and the column with the changed square, and that square, from the graph.
      expect(held.renderer.drawCounts.nodes - drawnBefore).toBe(3)
      // The second column, drawn from its picture, now from 180 to 280.
      expect(pixelAt(ck, held.surface, 275, 20)).toEqual(BLUE)
      expect(pixelAt(ck, held.surface, 175, 20)).toEqual(GREY)
      expect(pixelAt(ck, held.surface, 260 + 50, 10 + 48 + 10)).toEqual(RED)
    } finally {
      held.dispose()
    }
  })

  test('draws parts to pictures as time allows, and the rest from the graph meanwhile', () => {
    const held = heldColumns()
    try {
      held.render()
      held.render()
      const [, second] = held.columns
      held.change(held.frame.id, { width: 540 })
      held.change(second.id, { x: second.x + 30 })
      // The frame's time is spent before the first part.
      let clock = 0
      const now = spyOn(performance, 'now').mockImplementation(() => (clock += 10))
      let spent
      try {
        spent = held.render()
      } finally {
        now.mockRestore()
      }
      expect(spent.drawnDirect).toBe(1)
      expect(spent.pictured).toBe(0)
      expect(pixelAt(ck, held.surface, 140 + 30 + 50, 20)).toEqual(BLUE)
      expect(pixelAt(ck, held.surface, 140 + 10, 20)).toEqual(GREY)
      held.change(held.frame.id, { width: 560 })
      const next = held.render()
      expect(next.pictured).toBe(4)
      expect(pixelAt(ck, held.surface, 140 + 30 + 50, 20)).toEqual(BLUE)
    } finally {
      held.dispose()
    }
  })
})
