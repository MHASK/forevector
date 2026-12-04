import type { PlayerScene, PlayerSlide } from '@open-pencil/core/present'
import type { PrototypeDevice, SceneGraph } from '@open-pencil/scene-graph'
import type { AnimatedLayer } from '@open-pencil/scene-graph/motion'
import type { Color, Vector } from '@open-pencil/scene-graph/primitives'
import { transitionFrames, type LayerFrame, type SlideFrame } from '@open-pencil/scene-graph/slides'

import { DEFAULT_PROTOTYPE_BACKGROUND, screenSize } from '../device'
import {
  boxInFrame,
  fitScreen,
  scrollContainers,
  scrollOffsets,
  type ScreenPlace,
  type ScrollContainer
} from './layout'
import { smartFrames } from './smart'
import { progress, type PlayerMove, type PlayerOverlay, type PlayerState } from './state'

/**
 * Forevector: what the player draws at a moment: the frame on show in the device's screen,
 * scrolled, a frame coming in and the one going while they move, the overlays open over it, and
 * variants in their instances' places, as the presentation canvas draws slides.
 */

const STILL: SlideFrame = { x: 0, y: 0, opacity: 1, dim: 0 }

/** Where everything of the frame on show sits, which input reads back from the window. */
export interface PlayerLayout {
  screen: Vector
  place: ScreenPlace
  containers: Map<string, ScrollContainer>
  offsets: Map<string, Vector>
  /** Each open overlay's place in the window, the top one last. */
  overlays: { overlay: PlayerOverlay; place: ScreenPlace }[]
}

export interface PlayerView {
  viewport: Vector
  /** Room the player's bar takes at the window's bottom, in CSS pixels. */
  bottomRoom: number
  device: PrototypeDevice | null
  background: Color | null
}

/** The frame on show laid out in the window at `now`. */
export function playerLayout(
  graph: SceneGraph,
  state: PlayerState,
  view: PlayerView,
  now: number
): PlayerLayout | null {
  const frame = graph.getNode(state.frameId)
  if (!frame) return null
  const screen = screenSize(view.device, frame)
  const place = fitScreen(screen, view.viewport, view.bottomRoom)
  const containers = scrollContainers(graph, frame.id, screen)
  const offsets = scrollOffsets(graph, state, containers, now)
  const overlays = state.overlays.map((overlay) => ({
    overlay,
    place: {
      x: place.x + overlay.at.x * place.scale,
      y: place.y + overlay.at.y * place.scale,
      scale: place.scale
    }
  }))
  return { screen, place, containers, offsets, overlays }
}

function addLayer(layers: Map<string, LayerFrame>, id: string, frame: LayerFrame) {
  const known = layers.get(id)
  layers.set(
    id,
    known
      ? { x: known.x + frame.x, y: known.y + frame.y, opacity: known.opacity * frame.opacity }
      : frame
  )
}

/** A frame moved by a slide frame's fractions of the screen, as the canvas draws it. */
function slide(
  id: string,
  frame: SlideFrame,
  place: ScreenPlace,
  size: Vector,
  shade?: Color
): PlayerSlide {
  return { id, frame, place, size: { width: size.x, height: size.y }, ...(shade && { shade }) }
}

/** The colour washed over the frame under the top overlay, faded in as it opens. */
function shadeFor(state: PlayerState, now: number): Color | undefined {
  const top = state.overlays.at(-1) ?? state.move?.leaving
  const background = top?.settings.background
  if (!background) return undefined
  const move = state.move
  if (!move || (move.kind !== 'overlay-in' && move.kind !== 'overlay-out') || move.from)
    return background
  const { position } = progress(move.transition, move.start, now)
  const shown = move.kind === 'overlay-in' ? position : 1 - position
  return { ...background, a: background.a * Math.min(1, Math.max(0, shown)) }
}

/** What the player draws at `now`. */
export function playerScene(
  graph: SceneGraph,
  state: PlayerState,
  view: PlayerView,
  now: number
): PlayerScene {
  const background = view.background ?? DEFAULT_PROTOTYPE_BACKGROUND
  const layout = playerLayout(graph, state, view, now)
  const layers = new Map<string, LayerFrame>()
  const motion = new Map<string, AnimatedLayer>()
  if (!layout) return { slides: [], layers, motion, background }
  const { screen, place } = layout
  for (const [id, offset] of layout.offsets) addLayer(layers, id, { ...offset, opacity: 1 })

  const slides: PlayerSlide[] = []
  const move = state.move
  const shade = shadeFor(state, now)
  if (move?.kind === 'navigate' && move.from && move.to)
    pushNavigation(
      { graph, state, view, layout, now, layers, motion, slides },
      move,
      [move.from, move.to],
      shade
    )
  else slides.push(slide(state.frameId, STILL, place, screen, shade))

  pushVariants(graph, state, layout, layers, slides)
  pushOverlays(graph, state, layout, now, slides)
  return { slides, layers, motion, background }
}

/** What a frame of the player is drawn from, and where it is drawn into. */
interface Drawing {
  graph: SceneGraph
  state: PlayerState
  view: PlayerView
  layout: PlayerLayout
  now: number
  layers: Map<string, LayerFrame>
  motion: Map<string, AnimatedLayer>
  slides: PlayerSlide[]
}

/** The frame going and the one coming while a navigation plays, matched up by Smart animate. */
function pushNavigation(
  drawing: Drawing,
  move: PlayerMove,
  [from, to]: [string, string],
  shade: Color | undefined
) {
  const { graph, state, view, layout, now, layers, motion, slides } = drawing
  const { screen, place } = layout
  const raw = progress(move.transition, move.start, now).position
  const position = move.reverse ? 1 - raw : raw
  // Backwards, the frame going is the one that came, and the one coming the one it left.
  const [first, second] = move.reverse ? [to, from] : [from, to]
  const firstFrame = graph.getNode(first)
  const firstScreen = firstFrame ? screenSize(view.device, firstFrame) : screen
  // The frame going stays scrolled as it was left.
  const other = first === state.frameId ? second : first
  const otherFrame = graph.getNode(other)
  if (otherFrame) {
    const containers = scrollContainers(graph, other, screenSize(view.device, otherFrame))
    for (const [id, offset] of scrollOffsets(graph, state, containers, now))
      addLayer(layers, id, { ...offset, opacity: 1 })
  }
  if (move.transition.style === 'SMART_ANIMATE' || move.transition.matchLayers) {
    const smart = smartFrames(graph, first, second, position)
    for (const [id, frame] of smart.fromLayers) addLayer(layers, id, frame)
    for (const [id, frame] of smart.toLayers) addLayer(layers, id, frame)
    for (const [id, layer] of smart.motion) motion.set(id, layer)
    const frames =
      move.transition.style === 'SMART_ANIMATE'
        ? { from: { ...STILL, opacity: smart.fromOpacity }, to: STILL, above: 'to' as const }
        : transitionFrames(move.transition.style, position)
    slides.push(slide(first, frames.from, place, firstScreen))
    slides.push(slide(second, frames.to, place, screen, shade))
    return
  }
  const frames = transitionFrames(move.transition.style, position)
  const below = slide(first, frames.from, place, firstScreen)
  const above = slide(second, frames.to, place, screen, shade)
  if (frames.above === 'to') slides.push(below, above)
  else slides.push(above, below)
}

/** Each changed instance's variant, drawn in its place, the instance hidden. */
function pushVariants(
  graph: SceneGraph,
  state: PlayerState,
  layout: PlayerLayout,
  layers: Map<string, LayerFrame>,
  slides: PlayerSlide[]
) {
  for (const [instanceId, variantId] of state.variants) {
    const instance = graph.getNode(instanceId)
    const variant = graph.getNode(variantId)
    if (!instance || !variant) continue
    const inFrame = frameHolding(graph, instanceId, state, layout)
    if (!inFrame) continue
    const box = boxInFrame(graph, inFrame.frameId, instanceId)
    const moved = movedBy(graph, instanceId, layout.offsets)
    addLayer(layers, instanceId, { x: 0, y: 0, opacity: 0 })
    slides.push({
      id: variant.id,
      frame: STILL,
      place: {
        x: inFrame.place.x + (box.x + moved.x) * inFrame.place.scale,
        y: inFrame.place.y + (box.y + moved.y) * inFrame.place.scale,
        scale: inFrame.place.scale
      }
    })
  }
}

/** The frame on show or the open overlay an instance is in, with where that frame is placed. */
function frameHolding(
  graph: SceneGraph,
  id: string,
  state: PlayerState,
  layout: PlayerLayout
): { frameId: string; place: ScreenPlace } | null {
  const roots = new Map<string, ScreenPlace>([[state.frameId, layout.place]])
  for (const { overlay, place } of layout.overlays) roots.set(overlay.frameId, place)
  for (let node = graph.getNode(id); node; node = graph.getNode(node.parentId)) {
    const place = roots.get(node.id)
    if (place) return { frameId: node.id, place }
    if (!node.parentId) break
  }
  return null
}

/** How far the scrolling around a layer moves it. */
export function movedBy(
  graph: SceneGraph,
  id: string,
  offsets: ReadonlyMap<string, Vector>
): Vector {
  let x = 0
  let y = 0
  for (let node = graph.getNode(id); node; node = graph.getNode(node.parentId)) {
    const offset = offsets.get(node.id)
    if (offset) {
      x += offset.x
      y += offset.y
    }
    if (!node.parentId) break
  }
  return { x, y }
}

function pushOverlays(
  graph: SceneGraph,
  state: PlayerState,
  layout: PlayerLayout,
  now: number,
  slides: PlayerSlide[]
) {
  const move = state.move
  const entries = [...layout.overlays]
  if (move?.kind === 'overlay-out' && move.leaving)
    entries.push({
      overlay: move.leaving,
      place: {
        x: layout.place.x + move.leaving.at.x * layout.place.scale,
        y: layout.place.y + move.leaving.at.y * layout.place.scale,
        scale: layout.place.scale
      }
    })
  for (const { overlay, place } of entries) {
    const frame = graph.getNode(overlay.frameId)
    if (!frame) continue
    const size = { x: frame.width, y: frame.height }
    let shown = STILL
    if (move && (move.to === overlay.frameId || move.from === overlay.frameId)) {
      const raw = progress(move.transition, move.start, now).position
      if (move.kind === 'overlay-in' && move.to === overlay.frameId)
        shown = transitionFrames(move.transition.style, raw).to
      else if (move.kind === 'overlay-out' && move.from === overlay.frameId)
        shown = transitionFrames(move.transition.style, 1 - raw).to
    }
    slides.push(slide(frame.id, shown, place, size))
  }
}
