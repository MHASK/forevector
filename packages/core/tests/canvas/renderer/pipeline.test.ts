import { expect, spyOn, test } from 'bun:test'

import { effect } from '#core-tests/canvas/blur/helpers'

import { SceneGraph, type Effect } from '@onnich/scene-graph'
import { expectDefined } from '@onnich/test-support/assert'

import { SkiaRenderer } from '#core/canvas'
import { renderFromEditorState } from '#core/canvas/renderer/pipeline'
import { getCanvasKit } from '#core/canvaskit'
import { createDefaultEditorState } from '#core/editor'

const ck = await getCanvasKit()

function rendererWithFailingRect(effects: Effect[]) {
  const renderer = new SkiaRenderer(ck, expectDefined(ck.MakeSurface(40, 40), 'surface'))
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  graph.createNode('RECTANGLE', page.id, { width: 20, height: 20, effects })
  renderer.pageId = page.id
  renderer.viewportWidth = 40
  renderer.viewportHeight = 40
  const shapes = spyOn(renderer, 'renderShape').mockImplementation(() => {
    throw new Error('draw failed')
  })
  const render = () => renderer.render(graph, new Set(), {}, 1)
  const dispose = () => {
    shapes.mockRestore()
    renderer.destroy()
  }
  return { renderer, render, dispose }
}

test('a frame whose scene draw throws closes the saves it opened on the screen canvas', () => {
  const { renderer, render, dispose } = rendererWithFailingRect([])
  const canvas = renderer.surface.getCanvas()
  const entrySaves = canvas.getSaveCount()
  try {
    expect(render).toThrow('draw failed')
    expect(canvas.getSaveCount()).toBe(entrySaves)
  } finally {
    dispose()
  }
})

test('a layer-blurred node whose draw throws leaves the effect layer paint without a filter', () => {
  const { renderer, render, dispose } = rendererWithFailingRect([effect('LAYER_BLUR', 4)])
  const imageFilters = spyOn(renderer.effectLayerPaint, 'setImageFilter')
  try {
    expect(render).toThrow('draw failed')
    expect(imageFilters).toHaveBeenCalled()
    expect(imageFilters.mock.calls.at(-1)).toEqual([null])
  } finally {
    imageFilters.mockRestore()
    dispose()
  }
})

test('another page shown with image previews keeps the pages indexed and their tiles', () => {
  const renderer = new SkiaRenderer(ck, expectDefined(ck.MakeSurface(40, 40), 'surface'))
  const graph = new SceneGraph()
  const first = expectDefined(graph.getPages()[0], 'first page')
  const second = graph.addPage('Second')
  for (const page of [first, second]) {
    graph.createNode('RECTANGLE', page.id, { width: 20, height: 20 })
  }
  // More images than a document shows whole: the canvas draws previews of them.
  for (let index = 0; index < 200; index++) graph.images.set(`image-${index}`, new Uint8Array(4))
  renderer.images.previews.setDecoder({
    decode: () => Promise.reject(new Error('not decoded here')),
    destroy: () => undefined
  })
  const structure = spyOn(renderer.tiledScene, 'invalidateStructure')
  const released = spyOn(renderer.tiledScene, 'releasePictures')
  const state = createDefaultEditorState(first.id)
  try {
    renderFromEditorState(renderer, state, graph, null, 40, 40, false)
    expect(renderer.viewportImageRendering).toBe(true)
    structure.mockClear()
    state.currentPageId = second.id
    renderFromEditorState(renderer, state, graph, null, 40, 40, false)
    expect(released).toHaveBeenCalledTimes(1)
    expect(structure.mock.calls.filter((call) => call[0] === undefined)).toEqual([])
    // Another document still lets go of everything.
    renderFromEditorState(renderer, state, new SceneGraph(), null, 40, 40, false)
    expect(structure.mock.calls.filter((call) => call[0] === undefined)).toHaveLength(1)
  } finally {
    structure.mockRestore()
    released.mockRestore()
    renderer.destroy()
  }
})
