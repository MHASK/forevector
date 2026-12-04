import { afterEach, describe, expect, spyOn, test } from 'bun:test'

import { toUint8Array } from 'js-base64'

import type { Fill } from '@open-pencil/scene-graph'
import { fetchStub } from '@open-pencil/test-support/fetch'

import { createEditorStore } from '@/app/editor/session/create'
import { vectorizeCredentialRef } from '@/app/editor/vectorize/credentials'
import {
  applyRemovedBackground,
  backgroundTarget,
  canRemoveImageBackground,
  REMOVE_BACKGROUND_LABEL,
  removeImageBackground
} from '@/app/forevector/images/background/action'
import { backgroundProviderChoice } from '@/app/forevector/images/background/preferences'
import { appCredentialServices } from '@/app/settings/credentials/app'
import { settingsDialogOpen } from '@/app/settings/dialog'
import { toast } from '@/app/shell/ui'

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const CUT_OUT = toUint8Array(PNG_BASE64)
const black = { r: 0, g: 0, b: 0, a: 1 }

function imageFill(imageHash: string, extra: Partial<Fill> = {}): Fill {
  return {
    type: 'IMAGE',
    color: black,
    opacity: 0.8,
    visible: true,
    imageHash,
    imageScaleMode: 'FIT',
    ...extra
  }
}

function editorWithImage(fills?: (hash: string) => Fill[]) {
  const store = createEditorStore()
  const source = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7, 7])
  const hash = store.storeImage(source)
  const node = store.graph.createNode('RECTANGLE', store.state.currentPageId, {
    width: 40,
    height: 30,
    fills: fills?.(hash) ?? [
      { type: 'SOLID', color: black, opacity: 1, visible: true },
      imageFill(hash)
    ]
  })
  store.select([node.id])
  return { store, nodeId: node.id, hash, source }
}

afterEach(() => {
  backgroundProviderChoice.value = null
  settingsDialogOpen.value = false
})

describe('which image Remove background works on', () => {
  test('the topmost visible image fill, never a hidden one or a solid', () => {
    const { store } = editorWithImage()
    const page = store.state.currentPageId
    const layered = store.graph.createNode('RECTANGLE', page, {
      fills: [imageFill('bottom'), imageFill('middle'), imageFill('top', { visible: false })]
    })
    expect(backgroundTarget(layered)?.index).toBe(1)
    expect(backgroundTarget(layered)?.fill.imageHash).toBe('middle')
    const solid = store.graph.createNode('RECTANGLE', page, {
      fills: [{ type: 'SOLID', color: black, opacity: 1, visible: true }]
    })
    expect(backgroundTarget(solid)).toBeNull()
  })

  test('is offered for one unlocked image layer only', () => {
    const { store, nodeId } = editorWithImage()
    expect(canRemoveImageBackground(store)).toBe(true)
    store.graph.updateNode(nodeId, { locked: true })
    expect(canRemoveImageBackground(store)).toBe(false)
    store.graph.updateNode(nodeId, { locked: false })
    const other = store.graph.createNode('RECTANGLE', store.state.currentPageId, {})
    store.select([nodeId, other.id])
    expect(canRemoveImageBackground(store)).toBe(false)
    store.select([other.id])
    expect(canRemoveImageBackground(store)).toBe(false)
  })
})

describe('the result on the layer', () => {
  test('swaps in the new image, keeps the rest of the fill, and undoes in one step', () => {
    const { store, nodeId, hash } = editorWithImage()
    const node = store.graph.getNode(nodeId)
    if (!node) throw new Error('Expected the image layer')
    const target = backgroundTarget(node)
    if (!target) throw new Error('Expected an image fill')

    expect(applyRemovedBackground(store, nodeId, target, CUT_OUT)).toBe(true)
    const [solid, image] = store.graph.getNode(nodeId)?.fills ?? []
    expect(solid.type).toBe('SOLID')
    expect(image.imageHash).not.toBe(hash)
    expect(image).toMatchObject({ imageScaleMode: 'FIT', opacity: 0.8, visible: true })
    expect(store.graph.images.get(image.imageHash ?? '')).toEqual(CUT_OUT)
    expect(store.undo.undoLabel).toBe(REMOVE_BACKGROUND_LABEL)

    store.undo.undo()
    expect(store.graph.getNode(nodeId)?.fills[1].imageHash).toBe(hash)
    expect(store.undo.canUndo).toBe(false)
  })

  test('is refused when the layer’s image changed meanwhile', () => {
    const { store, nodeId } = editorWithImage()
    const node = store.graph.getNode(nodeId)
    const target = node && backgroundTarget(node)
    if (!target) throw new Error('Expected an image fill')
    const replaced = store.storeImage(new Uint8Array([1, 2, 3, 4]))
    store.graph.updateNode(nodeId, { fills: [imageFill(replaced)] })

    expect(applyRemovedBackground(store, nodeId, target, CUT_OUT)).toBe(false)
    expect(store.graph.getNode(nodeId)?.fills[0].imageHash).toBe(replaced)
  })
})

describe('Remove background, from the menu', () => {
  test('with fal.ai chosen, sends the layer’s image with the saved key and applies the answer', async () => {
    const { store, nodeId, hash } = editorWithImage()
    backgroundProviderChoice.value = 'fal'
    await appCredentialServices.manager.set(vectorizeCredentialRef('fal'), 'test-key')
    const bodies: string[] = []
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(
      fetchStub(async (_, init) => {
        bodies.push(typeof init?.body === 'string' ? init.body : '')
        return Response.json({ image: { url: `data:image/png;base64,${PNG_BASE64}` } })
      })
    )
    const info = spyOn(toast, 'info')
    try {
      await removeImageBackground(store, nodeId)
      expect(bodies).toHaveLength(1)
      const fill = store.graph.getNode(nodeId)?.fills[1]
      expect(fill?.imageHash).not.toBe(hash)
      expect(store.graph.images.get(fill?.imageHash ?? '')).toEqual(CUT_OUT)
      expect(info.mock.calls.at(-1)?.[0]).toBe('Background removed.')
    } finally {
      fetchSpy.mockRestore()
      info.mockRestore()
      await appCredentialServices.manager.clear(vectorizeCredentialRef('fal'))
    }
  })

  test('without a key, asks for one in Settings and changes nothing', async () => {
    const { store, nodeId, hash } = editorWithImage()
    backgroundProviderChoice.value = 'recraft'
    const fetchSpy = spyOn(globalThis, 'fetch')
    const error = spyOn(toast, 'error')
    try {
      await removeImageBackground(store, nodeId)
      expect(fetchSpy).not.toHaveBeenCalled()
      expect(error.mock.calls[0]?.[0]).toContain('Recraft')
      expect(settingsDialogOpen.value).toBe(true)
      expect(store.graph.getNode(nodeId)?.fills[1].imageHash).toBe(hash)
      expect(store.undo.canUndo).toBe(false)
    } finally {
      fetchSpy.mockRestore()
      error.mockRestore()
    }
  })

  test('a rejected key is reported, and the layer keeps its image', async () => {
    const { store, nodeId, hash } = editorWithImage()
    backgroundProviderChoice.value = 'fal'
    await appCredentialServices.manager.set(vectorizeCredentialRef('fal'), 'test-key')
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(
      fetchStub(async () => new Response('{"detail":"no"}', { status: 401 }))
    )
    const error = spyOn(toast, 'error')
    try {
      await removeImageBackground(store, nodeId)
      expect(error.mock.calls[0]?.[0]).toContain('fal.ai API key was rejected')
      expect(store.graph.getNode(nodeId)?.fills[1].imageHash).toBe(hash)
    } finally {
      fetchSpy.mockRestore()
      error.mockRestore()
      await appCredentialServices.manager.clear(vectorizeCredentialRef('fal'))
    }
  })
})
