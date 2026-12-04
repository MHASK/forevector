import type {
  PrototypeAction,
  PrototypeReaction,
  SceneGraph,
  SceneNode
} from '@open-pencil/scene-graph'

import type { NodeAction } from '../model'
import { changingInstance } from './hit'
import { boxInFrame, containerOf } from './layout'
import { movedBy, type PlayerLayout } from './scene'
import {
  back,
  changeTo,
  closeOverlay,
  navigate,
  openOverlay,
  overlayPlace,
  scrollTo,
  swapOverlay,
  type PlayerState
} from './state'

/**
 * Forevector: an interaction's actions run in a playing prototype, one after another, each on
 * the state the one before left. Opening a link is the only thing that leaves the player: it is
 * handed to `openLink`.
 */

export interface RunContext {
  graph: SceneGraph
  layout: PlayerLayout
  now: number
  openLink: (url: string) => void
}

/** Where the layer that started an interaction is, which the hit path names, from the root. */
export interface Source {
  /** The layer whose interaction runs. */
  layerId: string
  /** The layers from the frame or overlay it is in down to it, and below. */
  path: readonly string[]
  /** Where the layer sits on the path. */
  depth: number
  /** The frame or overlay the path starts from. */
  rootId: string
}

export function runReaction(
  context: RunContext,
  state: PlayerState,
  reaction: PrototypeReaction,
  source: Source
): PlayerState {
  let next = state
  for (const action of reaction.actions) next = runAction(context, next, action, source)
  return next
}

function runAction(
  context: RunContext,
  state: PlayerState,
  action: PrototypeAction,
  source: Source
): PlayerState {
  const { graph, now } = context
  switch (action.type) {
    case 'BACK':
      return back(state, now)
    case 'CLOSE': {
      const inOverlay = state.overlays.some((overlay) => overlay.frameId === source.rootId)
      return closeOverlay(state, inOverlay ? source.rootId : null, now)
    }
    case 'URL':
      if (action.url) context.openLink(action.url)
      return state
    case 'UNSUPPORTED':
      return state
  }
  const destination = action.destinationId ? graph.getNode(action.destinationId) : null
  if (!destination) return state
  switch (action.navigation) {
    case 'NAVIGATE':
      return navigate(state, destination.id, action.transition, now, action.preserveScrollPosition)
    case 'SWAP':
      return swapOverlay(state, destination, action.transition, now)
    case 'OVERLAY':
      return runOverlay(context, state, action, destination, source)
    case 'SCROLL_TO':
      return runScroll(context, state, action, destination)
    case 'CHANGE_TO': {
      const instanceId = changingInstance(graph, source.path, source.depth)
      return instanceId ? changeTo(state, instanceId, destination.id) : state
    }
  }
  return state
}

/** Opens an overlay; a manual one from the corner of the layer that opened it. */
function runOverlay(
  context: RunContext,
  state: PlayerState,
  action: NodeAction,
  destination: SceneNode,
  source: Source
): PlayerState {
  const { graph, layout, now } = context
  const box = boxInFrame(graph, source.rootId, source.layerId)
  const moved = movedBy(graph, source.layerId, layout.offsets)
  const rootOverlay = state.overlays.find((overlay) => overlay.frameId === source.rootId)
  const corner = {
    x: box.x + moved.x + (rootOverlay?.at.x ?? 0),
    y: box.y + moved.y + (rootOverlay?.at.y ?? 0)
  }
  const at = overlayPlace(
    destination.overlaySettings ?? {
      position: 'CENTER',
      closeOnClickOutside: false,
      background: null
    },
    { x: destination.width, y: destination.height },
    layout.screen,
    corner,
    action.overlayOffset
  )
  return openOverlay(state, destination, at, action.transition, now)
}

/** Scrolls the nearest container to the layer, measured where the document has it, unscrolled. */
function runScroll(
  context: RunContext,
  state: PlayerState,
  action: NodeAction,
  destination: SceneNode
): PlayerState {
  const { graph, layout, now } = context
  const container = containerOf(graph, layout.containers, destination.id)
  if (!container) return state
  const box = boxInFrame(graph, container.id, destination.id)
  const to = {
    x: Math.min(container.max.x, Math.max(0, box.x)),
    y: Math.min(container.max.y, Math.max(0, box.y))
  }
  return scrollTo(state, container.id, to, action.transition, now)
}
