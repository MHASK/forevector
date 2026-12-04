import * as v from 'valibot'

import type { SceneNode } from '@open-pencil/scene-graph'
import { imageSize } from '@open-pencil/scene-graph/images'
import { slotScope } from '@open-pencil/scene-graph/slots'
import { errorMessage } from '@open-pencil/std/errors'

import type { FigmaAPI } from '#core/figma-api'
import { graphOf } from '#core/figma-api/graph'
import { storeImage } from '#core/figma-api/images'
import type { FigmaNodeProxy } from '#core/figma-api/proxy'
import { prepareSlotInsertion } from '#core/figma-api/slots'

import { defineTool, layoutLength, layoutPosition, nodeSummary } from './schema'
import { STOCK_PHOTO_TARGET_TYPES, targetProblem } from './stock-photo/apply'

/**
 * Forevector: `generate_image`, a picture made from a prompt by the image service the person
 * chose, with their own key. Core holds no keys or network code of its own: the host sets the
 * generator, which also puts the brand's imagery guidance into the prompt.
 */

/** The shapes a generated picture can take, width to height, as image services offer them. */
export const IMAGE_ASPECTS = ['1:1', '4:3', '3:4', '3:2', '2:3', '16:9', '9:16'] as const

export type ImageAspect = (typeof IMAGE_ASPECTS)[number]

/** The longest prompt the tool takes, in characters. */
export const MAX_IMAGE_PROMPT_LENGTH = 4_000

/** The longest side a new layer gets from the picture's own size, in pixels. */
const MAX_PLACED_SIDE = 1024

/** Width over height of `aspect`. */
export function imageAspectRatio(aspect: ImageAspect): number {
  const [width, height] = aspect.split(':').map(Number)
  return width / height
}

/** The offered shape nearest a box of `width` by `height`, compared on a log scale. */
export function nearestImageAspect(width: number, height: number): ImageAspect {
  if (!(width > 0) || !(height > 0)) return '1:1'
  const ratio = Math.log(width / height)
  let best: ImageAspect = '1:1'
  for (const aspect of IMAGE_ASPECTS) {
    const distance = Math.abs(Math.log(imageAspectRatio(aspect)) - ratio)
    if (distance < Math.abs(Math.log(imageAspectRatio(best)) - ratio)) best = aspect
  }
  return best
}

export function isImageAspect(value: string): value is ImageAspect {
  return IMAGE_ASPECTS.some((aspect) => aspect === value)
}

export interface ImageGenerationRequest {
  /** What the person or agent asked for, before any brand guidance. */
  prompt: string
  aspect: ImageAspect
}

export interface GeneratedImage {
  /** PNG, JPEG, or WEBP bytes. */
  bytes: Uint8Array
  /** The prompt the service was sent, the brand's imagery guidance included. */
  prompt: string
  /** The service's name, as people know it: "OpenAI". */
  provider: string
}

/** Where pictures are made: the service the person chose, with their own key. */
export interface ImageGenerator {
  generate(request: ImageGenerationRequest, signal?: AbortSignal): Promise<GeneratedImage>
}

let generator: ImageGenerator | null = null

/** Sets where `generate_image` makes pictures; `null` when it can make none. */
export function setImageGenerator(next: ImageGenerator | null): void {
  generator = next
}

/** The generator `generate_image` and the canvas use, or null without one. */
export function getImageGenerator(): ImageGenerator | null {
  return generator
}

/**
 * Whether a layer can show a generated picture as its fill: a leaf placeholder or closed shape
 * that is not locked, by the rules `generate_image` and `search_stock_photos` follow.
 */
export function canFillWithGeneratedImage(
  node: Pick<SceneNode, 'type' | 'childIds' | 'vectorNetwork' | 'locked'>
): boolean {
  const types: ReadonlySet<string> = STOCK_PHOTO_TARGET_TYPES
  if (node.locked || !types.has(node.type)) return false
  if (node.type === 'VECTOR') return (node.vectorNetwork?.regions.length ?? 0) > 0
  return node.type === 'BOOLEAN_OPERATION' || node.childIds.length === 0
}

/** A layer name from a prompt: its first words, as a layer list shows them. */
export function generatedImageName(prompt: string): string {
  const words = prompt.trim().replace(/\s+/g, ' ')
  if (words.length <= 40) return words || 'Generated image'
  const cut = words.slice(0, 40)
  const space = cut.lastIndexOf(' ')
  return `${space > 20 ? cut.slice(0, space) : cut}…`
}

/** The size a new layer takes from a picture of `size`: its own, no longer than 1024 on a side. */
function placedSize(size: { width: number; height: number }, width?: number) {
  const ratio = size.width / size.height
  if (width !== undefined) return { width, height: Math.max(1, Math.round(width / ratio)) }
  const scale = Math.min(1, MAX_PLACED_SIDE / Math.max(size.width, size.height))
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale))
  }
}

interface NewLayerArgs {
  prompt: string
  x?: number
  y?: number
  width?: number
  name?: string
  parent_id?: string
}

/**
 * Why a new layer could not go under `parentId`, found before a picture is paid for and again
 * once it comes: an unknown parent, or the locked part of an instance, which
 * `prepareSlotInsertion` refuses without changing anything.
 */
function parentProblem(figma: FigmaAPI, parentId: string | undefined): string | null {
  if (!parentId) return null
  if (!figma.getNodeById(parentId)) return `Parent "${parentId}" not found`
  const graph = graphOf(figma)
  if (slotScope(graph, parentId).kind !== 'locked') return null
  try {
    prepareSlotInsertion(graph, parentId, 'generate_image')
  } catch (error) {
    return errorMessage(error)
  }
  return null
}

/** A new rectangle showing the picture, placed where asked or in the middle of the view. */
function placeNewLayer(
  figma: FigmaAPI,
  args: NewLayerArgs,
  size: { width: number; height: number },
  imageHash: string
): FigmaNodeProxy {
  const parent = args.parent_id ? figma.getNodeById(args.parent_id) : null
  if (parent) prepareSlotInsertion(graphOf(figma), parent.id, 'generate_image')
  const node = figma.createRectangle()
  const placed = placedSize(size, args.width)
  node.resize(placed.width, placed.height)
  const center = figma.viewport.center
  node.x = args.x ?? (parent ? 0 : Math.round(center.x - placed.width / 2))
  node.y = args.y ?? (parent ? 0 : Math.round(center.y - placed.height / 2))
  node.name = args.name ?? generatedImageName(args.prompt.trim())
  node.fills = [{ type: 'IMAGE', imageHash, scaleMode: 'FILL' }]
  if (parent) parent.appendChild(node)
  return node
}

const NO_GENERATOR =
  'Image generation is not set up. Ask the user to choose an image service and add its key in ' +
  'Settings › Integrations › Image generation (OpenAI, Google, Recraft, or fal.ai).'

export const generateImage = defineTool({
  name: 'generate_image',
  description:
    'Generate a picture from a prompt with the image service the user chose (their own key), ' +
    "following the brand's imagery guidance, which is added to the prompt for you. With `id`, " +
    'fills that leaf image placeholder or closed shape; without it, places a new image layer. ' +
    'Each picture costs the user money, so generate only what the design needs, and prefer ' +
    'search_stock_photos for ordinary photos. Returns the layer, the service, and the prompt sent.',
  execution: { kind: 'async', mutation: 'document' },
  // A page's WebMCP gets document tools only; a picture spends the person's money.
  exposure: { webmcp: false },
  capabilities: ['document:write', 'network:access'],
  input: v.strictObject({
    prompt: v.pipe(
      v.string(),
      v.minLength(1),
      v.maxLength(MAX_IMAGE_PROMPT_LENGTH),
      v.description('What the picture shows, in natural language')
    ),
    id: v.optional(
      v.pipe(v.string(), v.description('Leaf image placeholder or closed shape to fill'))
    ),
    aspect: v.optional(
      v.pipe(
        v.picklist(IMAGE_ASPECTS),
        v.description("Width:height; the target's shape, or 1:1 for a new layer, by default")
      )
    ),
    x: v.optional(layoutPosition('X of a new layer in its parent or on the page')),
    y: v.optional(layoutPosition('Y of a new layer in its parent or on the page')),
    width: v.optional(layoutLength("Width of a new layer; the picture's own size by default", 1)),
    name: v.optional(v.pipe(v.string(), v.description('Name of a new layer'))),
    parent_id: v.optional(v.pipe(v.string(), v.description('Parent of a new layer')))
  }),
  execute: async (figma, args) => {
    const prompt = args.prompt.trim()
    if (!prompt) return { error: 'Describe the picture in `prompt`' }
    const target = args.id ? figma.getNodeById(args.id) : null
    if (args.id && !target) return { error: `Node "${args.id}" not found` }
    const problem = target ? targetProblem(target, 'image') : parentProblem(figma, args.parent_id)
    if (problem) return { error: problem }
    const active = generator
    if (!active) return { error: NO_GENERATOR }
    const aspect = args.aspect ?? (target ? nearestImageAspect(target.width, target.height) : '1:1')

    let image: GeneratedImage
    try {
      image = await graphOf(figma).waitOutsideEdit(active.generate({ prompt, aspect }))
    } catch (error) {
      return { error: `Image generation failed: ${errorMessage(error)}` }
    }
    const size = imageSize(image.bytes)
    if (!size) return { error: `${image.provider} returned something that is not a picture` }

    const graph = graphOf(figma)
    if (target) {
      // Someone may have removed or changed the target while the picture was made.
      const current = args.id ? figma.getNodeById(args.id) : null
      if (!current) return { error: `Node "${args.id}" not found` }
      const changed = targetProblem(current, 'image')
      if (changed) return { error: changed }
      current.fills = [
        { type: 'IMAGE', imageHash: storeImage(graph, image.bytes), scaleMode: 'FILL' }
      ]
      return { ...nodeSummary(current), provider: image.provider, prompt: image.prompt }
    }
    // The parent may have gone, or become part of an instance, while the picture was made.
    const parentLost = parentProblem(figma, args.parent_id)
    if (parentLost) return { error: parentLost }
    const node = placeNewLayer(figma, args, size, storeImage(graph, image.bytes))
    return {
      ...nodeSummary(node),
      width: node.width,
      height: node.height,
      provider: image.provider,
      prompt: image.prompt
    }
  }
})
