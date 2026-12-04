/**
 * Forevector: Remove background on an image layer. The layer's image fill takes a new image, the
 * same picture with its background made transparent, and keeps its scale mode, crop, and
 * adjustments, in one undo step. Made on this Mac (Apple Vision) or by the person's own fal or
 * Recraft key, the same key vectorization uses.
 */
import type { Fill, SceneNode } from '@open-pencil/scene-graph'
import { meshOfPaint } from '@open-pencil/scene-graph/mesh'
import { shaderOfPaint } from '@open-pencil/scene-graph/shaders'
import { errorMessage } from '@open-pencil/std/errors'

import type { EditorStore } from '@/app/editor/active-store'
import { resolveVectorizeCredential } from '@/app/editor/vectorize/credentials'
import { notificationMessages } from '@/app/i18n/notifications'
import { openSettingsDialog } from '@/app/settings/dialog'
import { toast } from '@/app/shell/ui'

import { removeBackgroundOnDevice } from './device'
import { resolveBackgroundProvider } from './preferences'
import { getBackgroundService } from './providers'
import {
  BackgroundAuthError,
  BackgroundNoSubjectError,
  BackgroundUnavailableError,
  type BackgroundProviderID
} from './types'

export const REMOVE_BACKGROUND_LABEL = 'Remove background'
const ERROR_MAX_LENGTH = 240

const activeStores = new WeakSet<EditorStore>()

/** The image fill whose background is removed: the topmost visible one that holds an image. */
export interface BackgroundTarget {
  index: number
  fill: Fill & { imageHash: string }
}

/**
 * The image fill of `node` Remove background works on, or null for none: the topmost visible
 * image fill with an image. A shader's or mesh gradient's frame is drawn, not a picture, so it is
 * left out.
 */
export function backgroundTarget(node: SceneNode): BackgroundTarget | null {
  for (let index = node.fills.length - 1; index >= 0; index--) {
    const fill = node.fills[index]
    if (fill.type !== 'IMAGE' || !fill.visible || !fill.imageHash) continue
    if (shaderOfPaint(node, fill) || meshOfPaint(node, fill)) continue
    return { index, fill: { ...fill, imageHash: fill.imageHash } }
  }
  return null
}

function selectedNode(store: EditorStore): SceneNode | null {
  if (store.state.selectedIds.size !== 1) return null
  const nodeId = store.state.selectedIds.values().next().value
  return (nodeId && store.graph.getNode(nodeId)) || null
}

export function canRemoveImageBackground(store: EditorStore): boolean {
  if (activeStores.has(store)) return false
  const node = selectedNode(store)
  return Boolean(node && !node.locked && backgroundTarget(node))
}

/**
 * Gives `nodeId`'s image fill `bytes` as its image, in one undo step, keeping every other setting
 * of the fill. Refuses, returning false, when the fill no longer shows the image the result was
 * made from.
 */
export function applyRemovedBackground(
  store: EditorStore,
  nodeId: string,
  from: BackgroundTarget,
  bytes: Uint8Array
): boolean {
  const node = store.graph.getNode(nodeId)
  const current = node ? backgroundTarget(node) : null
  if (!node || !current || current.index !== from.index) return false
  if (current.fill.imageHash !== from.fill.imageHash) return false
  const imageHash = store.storeImage(bytes)
  const fills = node.fills.map((fill, index) =>
    index === from.index ? { ...fill, imageHash } : fill
  )
  store.updateNodeWithUndo(nodeId, { fills }, REMOVE_BACKGROUND_LABEL)
  store.requestRender()
  return true
}

/** The image without its background, made by `provider`; null when a key is missing. */
async function removedBackground(
  provider: BackgroundProviderID,
  image: Uint8Array
): Promise<Uint8Array | null> {
  if (provider === 'device') return removeBackgroundOnDevice(image)
  const service = getBackgroundService(provider)
  const apiKey = await resolveVectorizeCredential(provider)
  if (!apiKey) {
    toast.error(
      notificationMessages.get().removeBackgroundCredentialRequired({ provider: service.name })
    )
    openSettingsDialog('services')
    return null
  }
  return service.removeBackground(image, apiKey)
}

function providerName(provider: BackgroundProviderID): string {
  return provider === 'device'
    ? notificationMessages.get().removeBackgroundThisDevice
    : getBackgroundService(provider).name
}

function shortError(error: unknown): string {
  const message =
    error instanceof TypeError ? error.message || 'Network request failed' : errorMessage(error)
  return message.length <= ERROR_MAX_LENGTH ? message : `${message.slice(0, ERROR_MAX_LENGTH)}…`
}

export async function removeImageBackground(store: EditorStore, nodeId: string): Promise<void> {
  if (activeStores.has(store)) return
  const node = store.graph.getNode(nodeId)
  const target = node ? backgroundTarget(node) : null
  if (!node || !target) return
  const messages = notificationMessages.get()
  const image = store.graph.images.get(target.fill.imageHash)
  if (!image) {
    toast.error(messages.removeBackgroundImageMissing)
    return
  }

  activeStores.add(store)
  let provider: BackgroundProviderID = 'device'
  try {
    provider = await resolveBackgroundProvider()
    toast.info(messages.removeBackgroundWorking)
    const bytes = await removedBackground(provider, image)
    if (!bytes) return
    if (!applyRemovedBackground(store, nodeId, target, bytes)) {
      toast.error(messages.removeBackgroundChanged)
      return
    }
    toast.info(messages.removeBackgroundDone)
  } catch (error) {
    if (error instanceof BackgroundNoSubjectError) {
      toast.error(messages.removeBackgroundNoSubject)
    } else if (error instanceof BackgroundUnavailableError) {
      toast.error(messages.removeBackgroundUnavailable)
      openSettingsDialog('services')
    } else if (error instanceof BackgroundAuthError) {
      toast.error(messages.removeBackgroundCredentialFailed({ error: error.message }))
      openSettingsDialog('services')
    } else {
      toast.error(
        messages.removeBackgroundFailed({
          provider: providerName(provider),
          error: shortError(error)
        })
      )
    }
  } finally {
    activeStores.delete(store)
  }
}
