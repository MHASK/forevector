import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'

import { fromUint8Array } from 'js-base64'

import { createDeferred } from '@open-pencil/std/async'
import { fetchStub } from '@open-pencil/test-support/fetch'

import { modelSettingsSnapshot, replaceAIModelSettings } from '@/app/ai/models/store'
import type { AIModelSettings } from '@/app/ai/models/types'
import { createEditorStore } from '@/app/editor/session/create'
import { vectorizeCredentialRef } from '@/app/editor/vectorize/credentials'
import { emptyBrand } from '@/app/forevector/canvas/brand/schema'
import { brand } from '@/app/forevector/canvas/brand/store'
import {
  canGenerateImage,
  imageGenerationDialog,
  openImageGeneration,
  selectedImageTarget
} from '@/app/forevector/images/generate'
import {
  applyGeneratedImage,
  GENERATE_IMAGE_LABEL,
  generateImageOnCanvas
} from '@/app/forevector/images/generate/action'
import { activeImageProvider } from '@/app/forevector/images/generate/credentials'
import { chosenImageProviderID } from '@/app/forevector/images/generate/preferences'
import { ImageGenerationKeyMissingError } from '@/app/forevector/images/generate/types'
import { appCredentialServices } from '@/app/settings/credentials/app'
import { providerCredentialRef } from '@/app/settings/credentials/migration'
import { settingsDialogOpen, settingsDialogSection } from '@/app/settings/dialog'
import { toast } from '@/app/shell/ui'

/** A placeholder, never a real key. */
const KEY = 'test-key'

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

const black = { r: 0, g: 0, b: 0, a: 1 }
const solid = { type: 'SOLID' as const, color: black, opacity: 1, visible: true }

function editor() {
  const store = createEditorStore()
  const page = store.state.currentPageId
  const card = store.graph.createNode('RECTANGLE', page, {
    name: 'Hero',
    x: 10,
    y: 20,
    width: 300,
    height: 200,
    fills: [solid]
  })
  return { store, page, card }
}

let models: AIModelSettings

beforeEach(() => {
  models = modelSettingsSnapshot()
})

afterEach(async () => {
  replaceAIModelSettings(models)
  chosenImageProviderID.value = null
  settingsDialogOpen.value = false
  brand.value = null
  await appCredentialServices.manager.clear(vectorizeCredentialRef('fal'))
  await appCredentialServices.manager.clear(providerCredentialRef('openai', 'image-test'))
})

describe('opening Generate image', () => {
  test('targets the one selected layer a picture can fill', () => {
    const { store, page, card } = editor()
    store.select([card.id])
    openImageGeneration(store)
    const dialog = imageGenerationDialog(store)
    expect(dialog.open).toBe(true)
    expect(dialog.placement.targetId).toBe(card.id)
    const text = store.graph.createNode('TEXT', page, { name: 'Caption' })
    store.select([text.id])
    expect(selectedImageTarget(store)).toBeNull()
    store.select([card.id, text.id])
    expect(selectedImageTarget(store)).toBeNull()
    store.graph.updateNode(card.id, { locked: true })
    store.select([card.id])
    expect(selectedImageTarget(store)).toBeNull()
  })

  test('without a target, a new layer goes where the menu opened', () => {
    const { store } = editor()
    store.select([])
    store.state.cursorCanvasX = 400
    store.state.cursorCanvasY = 300
    openImageGeneration(store)
    expect(imageGenerationDialog(store).placement).toEqual({
      targetId: null,
      point: { x: 400, y: 300 }
    })
  })

  test('is not offered in a read-only file', () => {
    const { store } = editor()
    expect(canGenerateImage(store)).toBe(true)
    store.state.hostRestrictions = { ...store.state.hostRestrictions, readOnly: true }
    expect(canGenerateImage(store)).toBe(false)
  })
})

describe('putting the picture on the canvas', () => {
  const image = { bytes: pngOfSize(1536, 1024), prompt: 'sent', provider: 'Test images' }

  test('fills the target in one undo step', () => {
    const { store, card } = editor()
    const placed = applyGeneratedImage(store, { targetId: card.id, point: null }, image, 'hills')
    expect(placed).toEqual({ id: card.id, placedAsNew: false })
    const fill = store.graph.getNode(card.id)?.fills[0]
    expect(fill).toMatchObject({ type: 'IMAGE', imageScaleMode: 'FILL', visible: true })
    expect(store.graph.images.get(fill?.imageHash ?? '')).toEqual(image.bytes)
    expect(store.undo.undoLabel).toBe(GENERATE_IMAGE_LABEL)
    store.undo.undo()
    expect(store.graph.getNode(card.id)?.fills).toEqual([solid])
  })

  test('places a new layer centred on the point, at the picture’s shape, in one undo step', () => {
    const { store, page, card } = editor()
    const placement = { targetId: null, point: { x: 1000, y: 500 } }
    const { id, placedAsNew } = applyGeneratedImage(store, placement, image, 'rolling hills')
    expect(placedAsNew).toBe(false)
    expect(store.graph.getNode(id)).toMatchObject({
      type: 'RECTANGLE',
      name: 'rolling hills',
      x: 744,
      y: 330,
      width: 512,
      height: 341
    })
    expect([...store.state.selectedIds]).toEqual([id])
    expect(store.undo.undoLabel).toBe(GENERATE_IMAGE_LABEL)
    store.undo.undo()
    expect(store.graph.getNode(id)).toBeUndefined()
    expect(store.graph.getNode(page)?.childIds).toEqual([card.id])
  })

  test('a target removed meanwhile gets a new layer instead, and the person is told', () => {
    const { store, card } = editor()
    store.graph.deleteNode(card.id)
    const placed = applyGeneratedImage(store, { targetId: card.id, point: null }, image, 'x')
    expect(placed.placedAsNew).toBe(true)
    expect(store.graph.getNode(placed.id)?.fills[0]?.type).toBe('IMAGE')
  })

  test('refuses an answer that is not a picture', () => {
    const { store } = editor()
    const html = { ...image, bytes: new TextEncoder().encode('<html>') }
    expect(() => applyGeneratedImage(store, { targetId: null, point: null }, html, 'x')).toThrow(
      'not a picture'
    )
  })
})

describe('Generate image, end to end with a mocked service', () => {
  test('without any key, names where to add one and opens Settings', async () => {
    const { store } = editor()
    const fetchSpy = spyOn(globalThis, 'fetch')
    const error = spyOn(toast, 'error')
    try {
      await expect(activeImageProvider()).rejects.toBeInstanceOf(ImageGenerationKeyMissingError)
      expect(await generateImageOnCanvas(store, 'a red door', '1:1')).toBe(false)
      expect(fetchSpy).not.toHaveBeenCalled()
      expect(error.mock.calls[0]?.[0]).toBe('Add an API key for OpenAI in Settings › Models.')
      expect(settingsDialogOpen.value).toBe(true)
      expect(settingsDialogSection.value).toBe('ai')
      expect(store.undo.canUndo).toBe(false)
    } finally {
      fetchSpy.mockRestore()
      error.mockRestore()
    }
  })

  test('uses the key of the OpenAI connection in Models, with the brand’s prompt', async () => {
    const { store, card } = editor()
    replaceAIModelSettings({
      ...models,
      connections: [
        ...models.connections,
        {
          id: 'connection-image-test',
          providerID: 'openai',
          customBaseURL: '',
          customAPIType: 'completions',
          credentialProfileId: 'image-test'
        }
      ]
    })
    await appCredentialServices.manager.set(providerCredentialRef('openai', 'image-test'), KEY)
    brand.value = {
      ...emptyBrand('Test'),
      imagery: { ...emptyBrand().imagery, prompt: 'Flat pastel illustration.' }
    }
    const sent: { authorization: string | null; body: unknown }[] = []
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(
      fetchStub(async (_, init) => {
        sent.push({
          authorization: new Headers(init?.headers).get('authorization'),
          body: JSON.parse(typeof init?.body === 'string' ? init.body : 'null')
        })
        return Response.json({ data: [{ b64_json: fromUint8Array(pngOfSize(1536, 1024)) }] })
      })
    )
    try {
      store.select([card.id])
      openImageGeneration(store)
      expect(await generateImageOnCanvas(store, 'a red door', '3:2')).toBe(true)
      expect(sent).toEqual([
        {
          authorization: `Bearer ${KEY}`,
          body: {
            model: 'gpt-image-1',
            prompt: 'Flat pastel illustration. a red door',
            size: '1536x1024',
            n: 1
          }
        }
      ])
      expect(store.graph.getNode(card.id)?.fills[0]?.type).toBe('IMAGE')
      expect(imageGenerationDialog(store).busy).toBe(false)
    } finally {
      fetchSpy.mockRestore()
    }
  })

  test('a refused key is reported and opens Settings, the layer unchanged', async () => {
    const { store, card } = editor()
    chosenImageProviderID.value = 'fal'
    await appCredentialServices.manager.set(vectorizeCredentialRef('fal'), KEY)
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(
      fetchStub(async () => Response.json({ detail: 'Unauthorized' }, { status: 401 }))
    )
    const error = spyOn(toast, 'error')
    try {
      store.select([card.id])
      openImageGeneration(store)
      expect(await generateImageOnCanvas(store, 'a red door', '1:1')).toBe(false)
      expect(error.mock.calls[0]?.[0]).toBe('fal.ai refused the API key. Check it in Settings.')
      expect(settingsDialogSection.value).toBe('services')
      expect(store.graph.getNode(card.id)?.fills).toEqual([solid])
    } finally {
      fetchSpy.mockRestore()
      error.mockRestore()
    }
  })

  test('a cancelled generation stops waiting and changes nothing', async () => {
    const { store, page, card } = editor()
    chosenImageProviderID.value = 'fal'
    await appCredentialServices.manager.set(vectorizeCredentialRef('fal'), KEY)
    const controller = new AbortController()
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(
      fetchStub(async () => {
        controller.abort()
        // The service never answers; the canvas stops waiting when the dialog is cancelled.
        return createDeferred<Response>().promise
      })
    )
    const error = spyOn(toast, 'error')
    try {
      store.select([])
      openImageGeneration(store)
      expect(await generateImageOnCanvas(store, 'x', '1:1', controller.signal)).toBe(false)
      expect(error).not.toHaveBeenCalled()
      expect(store.graph.getNode(page)?.childIds).toEqual([card.id])
      expect(imageGenerationDialog(store).busy).toBe(false)
    } finally {
      fetchSpy.mockRestore()
      error.mockRestore()
    }
  })
})
