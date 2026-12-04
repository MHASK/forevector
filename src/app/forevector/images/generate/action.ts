import { screenCenterInWorld } from '@open-pencil/core/geometry'
/**
 * Forevector: Generate image on the canvas. The picture fills the selected leaf shape, or comes
 * in as a new image layer where the menu opened, in one undo step. It is made by the service the
 * person chose with their own key, following the brand kit's imagery guidance (`generator.ts`).
 * The dialog loads this; the canvas menu only opens the dialog (`open.ts`).
 */
import {
  canFillWithGeneratedImage,
  generatedImageName,
  type GeneratedImage,
  type ImageAspect
} from '@open-pencil/core/tools'
import type { Fill } from '@open-pencil/scene-graph'
import { TRANSPARENT } from '@open-pencil/scene-graph/constants'
import { imageSize } from '@open-pencil/scene-graph/images'
import type { Vector } from '@open-pencil/scene-graph/primitives'
import { errorMessage } from '@open-pencil/std/errors'
import { untilAborted } from '@open-pencil/std/timing'

import type { EditorStore } from '@/app/editor/active-store'
import { notificationMessages } from '@/app/i18n/notifications'
import { openSettingsDialog } from '@/app/settings/dialog'
import { toast } from '@/app/shell/ui'

import { activeImageProvider } from './credentials'
import { imageGenerationDialog, type ImageGenerationPlacement } from './dialog'
import { generateWithBrand } from './generator'
import { chosenImageProviderID } from './preferences'
import { IMAGE_PROVIDER_DEFINITIONS, imageProviderDefinition } from './providers'
import { ImageGenerationAuthError, ImageGenerationKeyMissingError } from './types'

export const GENERATE_IMAGE_LABEL = 'Generate image'
/** A new layer's longest side, in canvas pixels; the picture keeps its own resolution. */
const NEW_LAYER_SIDE = 512
const SHOWN_ERROR_CHARS = 240

function imageFill(imageHash: string): Fill {
  return {
    type: 'IMAGE',
    imageHash,
    imageScaleMode: 'FILL',
    color: TRANSPARENT,
    opacity: 1,
    visible: true
  }
}

/** The middle of what the person sees, in canvas coordinates. */
function viewCenter(store: EditorStore): Vector {
  const { width, height } = store.getViewportSize()
  return screenCenterInWorld(store.state, width, height)
}

/** A size of `ratio`, width over height, whose longest side is `side`. */
function sizeOfRatio(ratio: number, side = NEW_LAYER_SIDE) {
  return ratio >= 1
    ? { width: side, height: Math.max(1, Math.round(side / ratio)) }
    : { width: Math.max(1, Math.round(side * ratio)), height: side }
}

/**
 * Puts `image` on the canvas in one undo step: as the target's fill while it can still take one,
 * else as a new layer centred on the placement's point. The id of the layer it shows in.
 */
export function applyGeneratedImage(
  store: EditorStore,
  placement: ImageGenerationPlacement,
  image: GeneratedImage,
  prompt: string
): { id: string; placedAsNew: boolean } {
  const size = imageSize(image.bytes)
  if (!size) throw new Error(`${image.provider} returned something that is not a picture`)
  const fill = imageFill(store.storeImage(image.bytes))
  const target = placement.targetId ? store.graph.getNode(placement.targetId) : undefined
  if (target && canFillWithGeneratedImage(target)) {
    store.updateNodeWithUndo(target.id, { fills: [fill] }, GENERATE_IMAGE_LABEL)
    store.requestRender()
    return { id: target.id, placedAsNew: false }
  }
  const center = placement.point ?? viewCenter(store)
  const { width, height } = sizeOfRatio(size.width / size.height)
  let id = ''
  store.undo.runBatch(GENERATE_IMAGE_LABEL, () => {
    id = store.createShape(
      'RECTANGLE',
      Math.round(center.x - width / 2),
      Math.round(center.y - height / 2),
      width,
      height,
      store.state.currentPageId,
      generatedImageName(prompt)
    )
    store.updateNodeWithUndo(id, { fills: [fill] }, GENERATE_IMAGE_LABEL)
  })
  store.select([id])
  store.requestRender()
  return { id, placedAsNew: Boolean(placement.targetId) }
}

function shortened(error: unknown): string {
  const text = (error instanceof TypeError && error.message) || errorMessage(error)
  return text.length > SHOWN_ERROR_CHARS ? `${text.slice(0, SHOWN_ERROR_CHARS)}…` : text
}

/** Tells the person why no picture came, and opens Settings where a key would help. */
function reportFailure(error: unknown, provider: string): void {
  const messages = notificationMessages.get()
  if (error instanceof ImageGenerationKeyMissingError) {
    const { name, keySource } = error.provider
    toast.error(
      keySource === 'models'
        ? messages.imageGenerationModelKeyRequired({ provider: name })
        : messages.imageGenerationServiceKeyRequired({ provider: name })
    )
    openSettingsDialog(keySource === 'models' ? 'ai' : 'services')
    return
  }
  if (error instanceof ImageGenerationAuthError) {
    toast.error(messages.imageGenerationKeyRefused({ provider: error.provider }))
    const refused = IMAGE_PROVIDER_DEFINITIONS.find(({ name }) => name === error.provider)
    openSettingsDialog(refused?.keySource === 'models' ? 'ai' : 'services')
    return
  }
  const name = provider || imageProviderDefinition(chosenImageProviderID.value ?? 'openai').name
  toast.error(messages.imageGenerationFailed({ provider: name, error: shortened(error) }))
}

/**
 * Makes a picture from `prompt` and puts it where the dialog was opened for. True once it is on
 * the canvas; false when it failed, which the person is told, or was cancelled.
 */
export async function generateImageOnCanvas(
  store: EditorStore,
  prompt: string,
  aspect: ImageAspect,
  signal?: AbortSignal
): Promise<boolean> {
  const dialog = imageGenerationDialog(store)
  if (dialog.busy) return false
  dialog.busy = true
  const placement = dialog.placement
  let provider = ''
  try {
    const active = await activeImageProvider()
    provider = active.provider.name
    const work = generateWithBrand(active.provider, active.apiKey, { prompt, aspect }, signal)
    // A cancelled dialog stops waiting at once; the service's answer is dropped when it comes.
    const image = signal ? await untilAborted(work, signal) : await work
    const { placedAsNew } = applyGeneratedImage(store, placement, image, prompt)
    if (placedAsNew) toast.info(notificationMessages.get().imageGenerationPlacedAsNew)
    return true
  } catch (error) {
    if (!signal?.aborted) reportFailure(error, provider)
    return false
  } finally {
    dialog.busy = false
  }
}
