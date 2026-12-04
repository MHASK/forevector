import * as v from 'valibot'

import {
  OVERLAY_POSITIONS,
  PROTOTYPE_TRIGGER_TYPES,
  type PrototypeAction,
  type PrototypeFlowStart,
  type PrototypeOverlaySettings,
  type PrototypeReaction,
  type PrototypeTransition,
  type SceneGraph,
  type SceneNode
} from '@open-pencil/scene-graph'
import { colorToHex8, parseColor } from '@open-pencil/scene-graph/color'
import type { Color } from '@open-pencil/scene-graph/primitives'
import {
  MOTION_DIRECTIONS,
  SLIDE_TRANSITION_KINDS,
  transitionDirection,
  transitionKind,
  transitionStyle
} from '@open-pencil/scene-graph/slides'
import {
  easingPreset,
  easingSchema,
  motionFromSpec,
  motionToSpec
} from '@open-pencil/scene-graph/variables'

import type { FigmaAPI } from '#core/figma-api'
import { graphOf } from '#core/figma-api/graph'
import { defineTool, toolFailure } from '#core/tools/schema'

/**
 * Forevector: a prototype for agents, as the Prototype tab shows it. get_prototype reads a layer's
 * interactions, scrolling and flow, or the page's flows and device; set_prototype writes them.
 * An interaction is a trigger and the actions it runs, each named as the tab names it.
 */

const ACTION_TYPES = [
  'NAVIGATE',
  'OVERLAY',
  'SWAP',
  'SCROLL_TO',
  'CHANGE_TO',
  'BACK',
  'CLOSE',
  'URL',
  'OTHER'
] as const
type ActionType = (typeof ACTION_TYPES)[number]

const DEFAULT_DURATION = 0.3

const transitionSchema = v.strictObject({
  kind: v.pipe(
    v.picklist(SLIDE_TRANSITION_KINDS),
    v.description('NONE is Instant; SMART_ANIMATE moves layers both frames name alike')
  ),
  direction: v.optional(
    v.pipe(v.picklist(MOTION_DIRECTIONS), v.description('Which way a push, slide or move goes'))
  ),
  duration: v.optional(v.pipe(v.number(), v.finite(), v.minValue(0), v.description('Seconds'))),
  easing: v.optional(
    v.pipe(
      v.union([v.string(), easingSchema]),
      v.description('A CSS easing such as "ease-out", or a name such as OUT_CUBIC')
    )
  ),
  matchLayers: v.optional(v.boolean())
})

const actionSchema = v.strictObject({
  type: v.pipe(
    v.picklist(ACTION_TYPES),
    v.description(
      'OTHER keeps an action this tool cannot write, read back at the same place in the ' +
        'interaction with the same id'
    )
  ),
  destination: v.optional(
    v.pipe(
      v.nullable(v.string()),
      v.description(
        'Layer ID: a top-level frame for NAVIGATE, OVERLAY and SWAP, a layer in the same frame ' +
          'for SCROLL_TO, a variant of the instance set for CHANGE_TO'
      )
    )
  ),
  url: v.optional(v.string()),
  newTab: v.optional(v.boolean()),
  transition: v.optional(v.nullable(transitionSchema)),
  preserveScroll: v.optional(v.boolean())
})

const interactionSchema = v.strictObject({
  id: v.optional(v.pipe(v.string(), v.description('Keep an interaction by its ID, as read'))),
  trigger: v.picklist(PROTOTYPE_TRIGGER_TYPES),
  delay: v.optional(
    v.pipe(
      v.number(),
      v.finite(),
      v.minValue(0),
      v.description('Seconds, for AFTER_TIMEOUT and the mouse triggers')
    )
  ),
  keys: v.optional(
    v.pipe(v.array(v.number()), v.description('Key codes held together, for ON_KEY_DOWN'))
  ),
  actions: v.array(actionSchema)
})
type InteractionSpec = v.InferOutput<typeof interactionSchema>
type ActionSpec = v.InferOutput<typeof actionSchema>
type TransitionSpec = v.InferOutput<typeof transitionSchema>

function transitionOutline(graph: SceneGraph, transition: PrototypeTransition | null) {
  if (!transition) return { kind: 'NONE' as const }
  return {
    kind: transitionKind(transition.style),
    direction: transitionDirection(transition.style),
    ...motionToSpec(graph, transition),
    matchLayers: transition.matchLayers
  }
}

function actionOutline(graph: SceneGraph, action: PrototypeAction) {
  if (action.type === 'BACK' || action.type === 'CLOSE') return { type: action.type }
  if (action.type === 'URL') return { type: 'URL', url: action.url, newTab: action.openInNewTab }
  if (action.type === 'UNSUPPORTED') return { type: 'OTHER', kind: action.kind }
  return {
    type: action.navigation,
    destination: action.destinationId,
    destinationName: action.destinationId
      ? (graph.getNode(action.destinationId)?.name ?? null)
      : null,
    transition: transitionOutline(graph, action.transition),
    preserveScroll: action.preserveScrollPosition
  }
}

function interactionOutline(graph: SceneGraph, reaction: PrototypeReaction) {
  const { trigger } = reaction
  return {
    id: reaction.id,
    trigger: trigger.type,
    delay: trigger.delay,
    keys: trigger.keyCodes,
    actions: reaction.actions.map((action) => actionOutline(graph, action))
  }
}

function layerOutline(graph: SceneGraph, node: SceneNode) {
  return {
    id: node.id,
    name: node.name,
    interactions: node.reactions.map((reaction) => interactionOutline(graph, reaction)),
    flowStart: node.flowStartingPoint
      ? { name: node.flowStartingPoint.name, description: node.flowStartingPoint.description }
      : null,
    overflow: node.overflowDirection,
    scrollBehavior: node.scrollBehavior,
    overlay: node.overlaySettings && {
      position: node.overlaySettings.position,
      closeOnClickOutside: node.overlaySettings.closeOnClickOutside,
      background: node.overlaySettings.background && colorToHex8(node.overlaySettings.background)
    }
  }
}

function topLevelFrames(graph: SceneGraph, pageId: string): SceneNode[] {
  return graph.getChildren(pageId).flatMap((node) => {
    if (node.type === 'SECTION') return topLevelFrames(graph, node.id)
    return node.type === 'FRAME' || node.type === 'COMPONENT' || node.type === 'INSTANCE'
      ? [node]
      : []
  })
}

function pageOutline(graph: SceneGraph, page: SceneNode) {
  const flows = topLevelFrames(graph, page.id)
    .filter((frame) => frame.flowStartingPoint)
    .sort((a, b) =>
      (a.flowStartingPoint?.position ?? '') < (b.flowStartingPoint?.position ?? '') ? -1 : 1
    )
  const interactive: string[] = []
  const visit = (id: string) => {
    for (const child of graph.getChildren(id)) {
      if (child.reactions.length > 0) interactive.push(child.id)
      visit(child.id)
    }
  }
  visit(page.id)
  return {
    page: page.id,
    flows: flows.map((frame) => ({
      frame: frame.id,
      name: frame.flowStartingPoint?.name ?? frame.name,
      description: frame.flowStartingPoint?.description ?? ''
    })),
    device: page.prototypeDevice,
    background: page.prototypeBackground && colorToHex8(page.prototypeBackground),
    interactive
  }
}

function transitionOf(
  graph: SceneGraph,
  spec: TransitionSpec | null | undefined,
  previous: PrototypeTransition | null
): PrototypeTransition | null {
  if (spec === undefined) return previous
  if (spec === null || spec.kind === 'NONE') return null
  const base: PrototypeTransition = previous ?? {
    style: 'DISSOLVE',
    duration: DEFAULT_DURATION,
    easing: easingPreset('OUT_CUBIC'),
    matchLayers: false
  }
  const direction =
    spec.direction ?? (previous && transitionDirection(previous.style)) ?? MOTION_DIRECTIONS[0]
  const style = transitionStyle(spec.kind, direction)
  if (style === 'NONE') return null
  const motion = motionFromSpec(
    graph,
    { duration: spec.duration, easing: spec.easing },
    { duration: base.duration, easing: base.easing }
  )
  return {
    style,
    duration: motion.duration,
    easing: motion.easing,
    matchLayers: spec.matchLayers ?? base.matchLayers
  }
}

/** The layer an action goes to: the one given, which must exist, or the one it went to. */
function destinationOf(
  graph: SceneGraph,
  given: string | null | undefined,
  previous: string | null
): string | null {
  if (given === undefined) return previous
  if (given && !graph.getNode(given)) throw new Error(`No layer ${given} to go to`)
  return given
}

function actionOf(
  graph: SceneGraph,
  spec: ActionSpec,
  previous: PrototypeAction | undefined
): PrototypeAction | null {
  const type: ActionType = spec.type
  if (type === 'OTHER') return previous?.type === 'UNSUPPORTED' ? previous : null
  if (type === 'BACK' || type === 'CLOSE') return { type }
  if (type === 'URL') return { type: 'URL', url: spec.url ?? '', openInNewTab: spec.newTab ?? true }
  const before = previous?.type === 'NODE' ? previous : null
  return {
    type: 'NODE',
    navigation: type,
    destinationId: destinationOf(graph, spec.destination, before?.destinationId ?? null),
    transition: transitionOf(graph, spec.transition, before?.transition ?? null),
    preserveScrollPosition: spec.preserveScroll ?? before?.preserveScrollPosition ?? false,
    overlayOffset: before?.overlayOffset ?? null
  }
}

function reactionOf(
  graph: SceneGraph,
  spec: InteractionSpec,
  previous: PrototypeReaction | undefined
): PrototypeReaction {
  return {
    id: previous?.id ?? `reaction-${crypto.randomUUID()}`,
    trigger: {
      type: spec.trigger,
      delay: spec.delay ?? (spec.trigger === 'AFTER_TIMEOUT' ? 0.8 : 0),
      device: previous?.trigger.device ?? 'KEYBOARD',
      keyCodes:
        spec.trigger === 'ON_KEY_DOWN' ? (spec.keys ?? previous?.trigger.keyCodes ?? []) : []
    },
    actions: spec.actions.flatMap(
      (action, index) => actionOf(graph, action, previous?.actions[index]) ?? []
    )
  }
}

const flowStartSchema = v.strictObject({
  name: v.string(),
  description: v.optional(v.string())
})
const overlaySchema = v.strictObject({
  position: v.optional(v.picklist(OVERLAY_POSITIONS)),
  closeOnClickOutside: v.optional(v.boolean()),
  background: v.optional(v.nullable(v.string()))
})

/** A top-level frame's flow start as given, after the page's other flows; null ends it. */
function flowStartOf(
  graph: SceneGraph,
  node: SceneNode,
  spec: v.InferOutput<typeof flowStartSchema> | null
): PrototypeFlowStart | null {
  if (!spec) return null
  const parent = graph.getNode(node.parentId ?? '')
  if (parent?.type !== 'CANVAS' && parent?.type !== 'SECTION')
    throw new Error('Only a top-level frame starts a flow')
  const pageId = parent.type === 'CANVAS' ? parent.id : (parent.parentId ?? '')
  const positions = topLevelFrames(graph, pageId)
    .flatMap((frame) => (frame.id !== node.id && frame.flowStartingPoint?.position) || [])
    .sort()
  return {
    name: spec.name,
    description: spec.description ?? node.flowStartingPoint?.description ?? '',
    position: node.flowStartingPoint?.position ?? `${positions.at(-1) ?? ''}a`
  }
}

function overlayBackground(
  graph: SceneGraph,
  given: string | null | undefined,
  current: Color | null
): Color | null {
  if (given === undefined) return current
  return given === null ? null : parseColor(given, graph.documentColorSpace)
}

/** How a frame opens as an overlay, with what is given changed. */
function overlayOf(
  graph: SceneGraph,
  node: SceneNode,
  spec: v.InferOutput<typeof overlaySchema>
): PrototypeOverlaySettings {
  const current = node.overlaySettings ?? {
    position: 'CENTER',
    closeOnClickOutside: false,
    background: null
  }
  return {
    position: spec.position ?? current.position,
    closeOnClickOutside: spec.closeOnClickOutside ?? current.closeOnClickOutside,
    background: overlayBackground(graph, spec.background, current.background)
  }
}

function layer(figma: FigmaAPI, id: string): { graph: SceneGraph; node: SceneNode } {
  const graph = graphOf(figma)
  const node = graph.getNode(id)
  if (!node) throw new Error(`No layer ${id}`)
  return { graph, node }
}

export const getPrototype = defineTool({
  name: 'get_prototype',
  documentKinds: ['design'],
  description:
    "Read a layer's prototype: its interactions (trigger and the actions it runs, each with " +
    'its destination and transition), whether it starts a flow, how it scrolls (overflow), how ' +
    'it sits while its frame scrolls (scrollBehavior), and how it opens as an overlay. Without ' +
    "an ID, read the current page's flows, prototype device and background, and the layers " +
    'with interactions. Use it before set_prototype.',
  execution: { kind: 'sync', mutation: 'none' },
  input: v.strictObject({
    id: v.optional(v.pipe(v.string(), v.description('Layer ID; omit for the current page')))
  }),
  execute: (figma, { id }) => {
    try {
      if (!id) {
        const graph = graphOf(figma)
        const page = graph.getNode(figma.currentPage.id)
        if (!page) throw new Error('No current page')
        return pageOutline(graph, page)
      }
      const { graph, node } = layer(figma, id)
      return layerOutline(graph, node)
    } catch (error) {
      return toolFailure(error)
    }
  }
})

export const setPrototype = defineTool({
  name: 'set_prototype',
  documentKinds: ['design'],
  description:
    "Write a layer's prototype, each field only when given. interactions replaces the list: " +
    'e.g. [{ trigger: "ON_CLICK", actions: [{ type: "NAVIGATE", destination: "<frame id>", ' +
    'transition: { kind: "PUSH", direction: "LEFT", duration: 0.3, easing: "ease-out" } }] }]; ' +
    "pass an interaction's id to keep it, and OTHER to keep an action read as OTHER. flowStart " +
    'makes a top-level frame start a flow, or null ends it. overflow lets a frame scroll; ' +
    'scrollBehavior keeps a layer FIXED or STICKY_SCROLLS while its frame scrolls. overlay sets ' +
    'how a frame opens as an overlay; its background is a colour such as "#00000040" or null.',
  execution: { kind: 'sync', mutation: 'document' },
  input: v.strictObject({
    id: v.pipe(v.string(), v.description('Layer ID')),
    interactions: v.optional(v.array(interactionSchema)),
    flowStart: v.optional(v.nullable(flowStartSchema)),
    overflow: v.optional(v.picklist(['NONE', 'HORIZONTAL', 'VERTICAL', 'BOTH'])),
    scrollBehavior: v.optional(v.picklist(['SCROLLS', 'FIXED', 'STICKY_SCROLLS'])),
    overlay: v.optional(overlaySchema)
  }),
  execute: (figma, { id, interactions, flowStart, overflow, scrollBehavior, overlay }) => {
    try {
      const { graph, node } = layer(figma, id)
      const changes: Partial<SceneNode> = {}
      if (interactions) {
        const byId = new Map(node.reactions.map((reaction) => [reaction.id, reaction]))
        changes.reactions = interactions.map((spec) =>
          reactionOf(graph, spec, spec.id ? byId.get(spec.id) : undefined)
        )
      }
      if (flowStart !== undefined) changes.flowStartingPoint = flowStartOf(graph, node, flowStart)
      if (overflow) changes.overflowDirection = overflow
      if (scrollBehavior) changes.scrollBehavior = scrollBehavior
      if (overlay) changes.overlaySettings = overlayOf(graph, node, overlay)
      graph.updateNode(node.id, changes)
      const updated = graph.getNode(node.id)
      return updated ? layerOutline(graph, updated) : { ok: true }
    } catch (error) {
      return toolFailure(error)
    }
  }
})
