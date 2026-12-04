import { afterEach, describe, expect, test } from 'bun:test'

import { getTool, setupToolTest } from '#core-tests/helpers/tools'

import {
  canFillWithGeneratedImage,
  generatedImageName,
  nearestImageAspect,
  setImageGenerator,
  type ImageGenerationRequest,
  type ImageGenerator
} from '@open-pencil/core/tools'

/** A PNG's signature and header, which is all a picture's size is read from. */
function pngOfSize(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(33)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  bytes.set([8, 6, 0, 0, 0], 24)
  return bytes
}

function fakeGenerator(
  bytes = pngOfSize(1536, 1024),
  asked: ImageGenerationRequest[] = []
): ImageGenerator {
  return {
    async generate(request) {
      asked.push(request)
      return { bytes, prompt: `Brand. ${request.prompt}`, provider: 'Test images' }
    }
  }
}

function setup() {
  const { graph, figma } = setupToolTest()
  const [page] = graph.getPages()
  const run = (args: Record<string, unknown>) => getTool('generate_image').execute(figma, args)
  return { graph, figma, page, run }
}

afterEach(() => setImageGenerator(null))

describe('generate_image tool', () => {
  test('tells the model to set a service up when there is none', async () => {
    const { run, graph, page } = setup()
    expect(await run({ prompt: 'a lighthouse at dusk' })).toEqual({
      error: expect.stringContaining('Settings › Integrations › Image generation')
    })
    expect(graph.getNode(page.id)?.childIds).toEqual([])
  })

  test('refuses a blank prompt before generating', async () => {
    const asked: ImageGenerationRequest[] = []
    setImageGenerator(fakeGenerator(undefined, asked))
    const { run } = setup()
    expect(await run({ prompt: '   ' })).toEqual({ error: 'Describe the picture in `prompt`' })
    expect(asked).toEqual([])
  })

  test('places a new image layer at the picture’s shape, no larger than 1024', async () => {
    const asked: ImageGenerationRequest[] = []
    setImageGenerator(fakeGenerator(pngOfSize(1536, 1024), asked))
    const { run, graph } = setup()
    const result = await run({ prompt: '  a lighthouse at dusk ' })
    expect(asked).toEqual([{ prompt: 'a lighthouse at dusk', aspect: '1:1' }])
    expect(result).toMatchObject({
      name: 'a lighthouse at dusk',
      type: 'RECTANGLE',
      width: 1024,
      height: 683,
      provider: 'Test images',
      prompt: 'Brand. a lighthouse at dusk'
    })
    const id = (result as { id: string }).id
    const node = graph.getNode(id)
    expect(node?.fills).toEqual([
      expect.objectContaining({ type: 'IMAGE', imageScaleMode: 'FILL' })
    ])
    const hash = node?.fills[0]?.imageHash ?? ''
    expect(graph.images.get(hash)).toEqual(pngOfSize(1536, 1024))
  })

  test('takes the shape, place, width, and name asked for', async () => {
    const asked: ImageGenerationRequest[] = []
    setImageGenerator(fakeGenerator(pngOfSize(1024, 1820), asked))
    const { run, graph } = setup()
    const result = await run({
      prompt: 'tall poster',
      aspect: '9:16',
      x: 40,
      y: 60,
      width: 180,
      name: 'Poster'
    })
    expect(asked[0]?.aspect).toBe('9:16')
    const node = graph.getNode((result as { id: string }).id)
    expect(node).toMatchObject({ name: 'Poster', x: 40, y: 60, width: 180, height: 320 })
  })

  test('fills a leaf target, asking for the shape nearest its own', async () => {
    const asked: ImageGenerationRequest[] = []
    setImageGenerator(fakeGenerator(pngOfSize(1536, 1024), asked))
    const { run, graph, page } = setup()
    const card = graph.createNode('RECTANGLE', page.id, { name: 'Hero', width: 300, height: 200 })
    const result = await run({ prompt: 'mountains', id: card.id })
    expect(asked).toEqual([{ prompt: 'mountains', aspect: '3:2' }])
    expect(result).toMatchObject({ id: card.id, provider: 'Test images' })
    expect(graph.getNode(card.id)?.fills).toEqual([
      expect.objectContaining({ type: 'IMAGE', imageScaleMode: 'FILL' })
    ])
    expect(graph.getNode(page.id)?.childIds).toEqual([card.id])
  })

  test('refuses targets a stock photo could not fill, before generating', async () => {
    const asked: ImageGenerationRequest[] = []
    setImageGenerator(fakeGenerator(undefined, asked))
    const { run, graph, page } = setup()
    const text = graph.createNode('TEXT', page.id, { name: 'Caption' })
    const frame = graph.createNode('FRAME', page.id, { name: 'Card' })
    graph.createNode('RECTANGLE', frame.id, { name: 'Inner' })
    expect(await run({ prompt: 'x', id: text.id })).toEqual({
      error: '"Caption" (TEXT) is not a suitable image target'
    })
    expect(await run({ prompt: 'x', id: frame.id })).toEqual({
      error: '"Card" has children — use a leaf image placeholder'
    })
    expect(await run({ prompt: 'x', id: 'missing' })).toEqual({
      error: 'Node "missing" not found'
    })
    expect(asked).toEqual([])
  })

  test('generates outside the edit, and passes the service’s failure on', async () => {
    let outside = 0
    const { run, graph } = setup()
    const wait = graph.waitOutsideEdit.bind(graph)
    graph.waitOutsideEdit = (promise) => {
      outside++
      return wait(promise)
    }
    setImageGenerator({
      async generate() {
        throw new Error('Test images refused the API key')
      }
    })
    expect(await run({ prompt: 'x' })).toEqual({
      error: 'Image generation failed: Test images refused the API key'
    })
    expect(outside).toBe(1)
  })

  test('refuses an answer that is not a picture', async () => {
    setImageGenerator(fakeGenerator(new TextEncoder().encode('<html>')))
    const { run, graph, page } = setup()
    expect(await run({ prompt: 'x' })).toEqual({
      error: 'Test images returned something that is not a picture'
    })
    expect(graph.getNode(page.id)?.childIds).toEqual([])
  })

  test('adds nothing when the target was removed while the picture was made', async () => {
    const { run, graph, page } = setup()
    const card = graph.createNode('RECTANGLE', page.id, { name: 'Hero', width: 100, height: 100 })
    setImageGenerator({
      async generate(request) {
        graph.deleteNode(card.id)
        return { bytes: pngOfSize(64, 64), prompt: request.prompt, provider: 'Test images' }
      }
    })
    expect(await run({ prompt: 'x', id: card.id })).toEqual({
      error: `Node "${card.id}" not found`
    })
    expect(graph.getNode(page.id)?.childIds).toEqual([])
  })

  test('refuses an unknown parent before generating, and one removed meanwhile after', async () => {
    const asked: ImageGenerationRequest[] = []
    setImageGenerator(fakeGenerator(undefined, asked))
    const { run, graph, page } = setup()
    expect(await run({ prompt: 'x', parent_id: 'missing' })).toEqual({
      error: 'Parent "missing" not found'
    })
    expect(asked).toEqual([])
    const frame = graph.createNode('FRAME', page.id, { name: 'Card', width: 200, height: 200 })
    setImageGenerator({
      async generate(request) {
        graph.deleteNode(frame.id)
        return { bytes: pngOfSize(64, 64), prompt: request.prompt, provider: 'Test images' }
      }
    })
    expect(await run({ prompt: 'x', parent_id: frame.id })).toEqual({
      error: `Parent "${frame.id}" not found`
    })
    expect(graph.getNode(page.id)?.childIds).toEqual([])
  })
})

describe('generated image helpers', () => {
  test('a target is a leaf placeholder or closed shape that is not locked', () => {
    const leaf = { childIds: [], vectorNetwork: null, locked: false }
    expect(canFillWithGeneratedImage({ ...leaf, type: 'RECTANGLE' })).toBe(true)
    expect(canFillWithGeneratedImage({ ...leaf, type: 'FRAME' })).toBe(true)
    expect(canFillWithGeneratedImage({ ...leaf, type: 'TEXT' })).toBe(false)
    expect(canFillWithGeneratedImage({ ...leaf, type: 'GROUP' })).toBe(false)
    expect(canFillWithGeneratedImage({ ...leaf, type: 'RECTANGLE', locked: true })).toBe(false)
    expect(canFillWithGeneratedImage({ ...leaf, type: 'FRAME', childIds: ['1:2'] })).toBe(false)
    expect(
      canFillWithGeneratedImage({ ...leaf, type: 'BOOLEAN_OPERATION', childIds: ['1:2'] })
    ).toBe(true)
    const network = { vertices: [], segments: [], regions: [] }
    expect(canFillWithGeneratedImage({ ...leaf, type: 'VECTOR', vectorNetwork: network })).toBe(
      false
    )
  })

  test('the nearest shape and a layer name from the prompt', () => {
    expect(nearestImageAspect(1920, 1080)).toBe('16:9')
    expect(nearestImageAspect(300, 200)).toBe('3:2')
    expect(nearestImageAspect(100, 130)).toBe('3:4')
    expect(nearestImageAspect(0, 10)).toBe('1:1')
    expect(generatedImageName('  a   red  door ')).toBe('a red door')
    expect(generatedImageName('')).toBe('Generated image')
    expect(
      generatedImageName('a quiet harbour town at first light with fishing boats and gulls')
    ).toBe('a quiet harbour town at first light…')
  })
})
