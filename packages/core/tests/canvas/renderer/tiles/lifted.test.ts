import { beforeAll, describe, expect, test } from 'bun:test'

import {
  color,
  createGridScene,
  idleRenderer,
  pixelAt,
  renderUntilSettled,
  stillController
} from '#core-tests/canvas/renderer/tiles/helpers'

import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { SceneGraph } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

let ck: Awaited<ReturnType<typeof getCanvasKit>>

beforeAll(async () => {
  ck = await getCanvasKit()
})

const BLUE = [51, 102, 204, 255]
const WHITE = [255, 255, 255, 255]
const RED = [204, 51, 51, 255]

/** The grid's first square, settled, with a drag holding it from now on; the second is red. */
function heldSquare() {
  const scene = createGridScene(ck)
  const page0 = expectDefined(scene.graph.getPages()[0], 'page')
  const second = expectDefined(scene.graph.getChildren(page0.id)[1], 'second square')
  scene.graph.updateNode(second.id, { fills: color(0.8, 0.2, 0.2) })
  const controller = stillController()
  renderUntilSettled(controller, scene)
  const page = expectDefined(scene.graph.getPages()[0], 'page')
  const square = expectDefined(scene.graph.getChildren(page.id)[0], 'square')
  controller.liftLayers(new Set([square.id]))
  let generation = 1
  const frame = () =>
    controller.renderFrame(scene.renderer, scene.surface.getCanvas(), scene.graph, generation, 0)
  const move = (dx: number, dy: number) => {
    const node = expectDefined(scene.graph.getNode(square.id), 'square')
    scene.graph.updateNode(square.id, { x: node.x + dx, y: node.y + dy })
    controller.invalidateNode(square.id, scene.graph, ['x', 'y'])
    generation++
  }
  const dispose = () => {
    controller.destroy()
    scene.renderer.destroy()
  }
  return { ...scene, controller, square, frame, move, dispose }
}

describe('lifted layers', () => {
  test('a press holds the layer without rendering tiles again, and draws its image the frame after', () => {
    const held = heldSquare()
    try {
      const press = held.frame()
      expect(held.controller.liftStats.lifts).toBe(1)
      expect(held.controller.liftStats.rasterized).toBe(0)
      expect(press.metrics.interruptibleCompleted).toBe(0)
      const hold = held.frame()
      expect(held.controller.liftStats.rasterized).toBe(1)
      expect(hold.metrics.interruptibleCompleted).toBe(0)
      expect(pixelAt(ck, held.surface, 40, 40)).toEqual(BLUE)
    } finally {
      held.dispose()
    }
  })

  test('a held layer that never moves lands without rendering tiles again', () => {
    const held = heldSquare()
    try {
      held.frame()
      held.frame()
      held.frame()
      held.controller.liftLayers(null)
      const released = held.frame()
      expect(held.controller.liftStats.lands).toBe(0)
      expect(released.metrics.interruptibleCompleted).toBe(0)
      expect(pixelAt(ck, held.surface, 40, 40)).toEqual(BLUE)
    } finally {
      held.dispose()
    }
  })

  test('a held layer leaves the tiles as it first moves, and draws where it moved', () => {
    const held = heldSquare()
    try {
      held.frame()
      held.frame()
      held.frame()
      held.move(0, 50)
      held.frame()
      expect(held.controller.liftStats.moved).toBeGreaterThan(0)
      expect(pixelAt(ck, held.surface, 40, 120)).toEqual(BLUE)
      // The tiles under where it lay render again without it.
      for (let frame = 0; frame < 10; frame++) held.frame()
      expect(pixelAt(ck, held.surface, 40, 20)).toEqual(WHITE)
      expect(pixelAt(ck, held.surface, 40, 120)).toEqual(BLUE)
      held.controller.liftLayers(null)
      for (let frame = 0; frame < 10; frame++) held.frame()
      expect(held.controller.liftStats.lands).toBe(1)
      expect(pixelAt(ck, held.surface, 40, 120)).toEqual(BLUE)
      expect(pixelAt(ck, held.surface, 40, 20)).toEqual(WHITE)
    } finally {
      held.dispose()
    }
  })

  test('a layer the page draws later draws over a lifted layer moved under it', () => {
    const held = heldSquare()
    try {
      held.frame()
      held.frame()
      held.move(60, 0)
      held.frame()
      for (let frame = 0; frame < 10; frame++) held.frame()
      expect(held.controller.liftStats.lands).toBe(0)
      // The red square, later in the page, over the blue one where they overlap.
      expect(pixelAt(ck, held.surface, 120, 40)).toEqual(RED)
      expect(pixelAt(ck, held.surface, 90, 40)).toEqual(BLUE)
      held.controller.liftLayers(null)
      for (let frame = 0; frame < 10; frame++) held.frame()
      expect(held.controller.liftStats.lands).toBe(1)
      expect(pixelAt(ck, held.surface, 120, 40)).toEqual(RED)
      expect(pixelAt(ck, held.surface, 90, 40)).toEqual(BLUE)
    } finally {
      held.dispose()
    }
  })

  test('a layer the page draws later beside a frame, past what the frame clips, leaves it free', () => {
    const graph = new SceneGraph()
    const page = expectDefined(graph.getPages()[0], 'page')
    const frame = graph.createNode('FRAME', page.id, {
      width: 300,
      height: 200,
      clipsContent: true,
      fills: color(0.9, 0.9, 0.9)
    })
    // Enough layers that the frame's own chunk and each of theirs are apart.
    for (let index = 0; index < 40; index++) {
      graph.createNode('RECTANGLE', frame.id, {
        x: 120 + (index % 10) * 15,
        y: 20 + Math.floor(index / 10) * 15,
        width: 10,
        height: 10,
        fills: color(0.2, 0.6, 0.2)
      })
    }
    // Reaches far below the frame, which clips it.
    graph.createNode('RECTANGLE', frame.id, {
      y: 20,
      width: 100,
      height: 600,
      fills: color(0.2, 0.4, 0.8)
    })
    graph.createNode('RECTANGLE', page.id, {
      x: 0,
      y: 400,
      width: 200,
      height: 100,
      fills: color(0.8, 0.2, 0.2)
    })
    const { surface, renderer } = idleRenderer(ck, page.id)
    const controller = stillController()
    try {
      renderUntilSettled(controller, { renderer, graph })
      controller.liftLayers(new Set([frame.id]))
      const render = () => controller.renderFrame(renderer, surface.getCanvas(), graph, 1, 0)
      render()
      render()
      expect(controller.liftStats.refused).toBe(0)
      expect(controller.liftStats.lifts).toBe(1)
    } finally {
      controller.destroy()
      renderer.destroy()
    }
  })
})
