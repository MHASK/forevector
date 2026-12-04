import * as v from 'valibot'

import type { NodeChange } from '@open-pencil/kiwi/fig/codec'
import { guidToString, isUnsetGuid } from '@open-pencil/kiwi/fig/guid'
import {
  PROTOTYPE_KEY_DEVICES,
  type OverflowDirection,
  type PrototypeAction,
  type PrototypeDevice,
  type PrototypeFlowStart,
  type PrototypeNavigation,
  type PrototypeOverlaySettings,
  type PrototypeReaction,
  type PrototypeTransition,
  type PrototypeTrigger,
  type PrototypeTriggerType,
  type SceneNode,
  type ScrollBehavior
} from '@open-pencil/scene-graph'
import type { Color } from '@open-pencil/scene-graph/primitives'
import { SLIDE_TRANSITION_STYLES } from '@open-pencil/scene-graph/slides'
import { remapReactionDestinations } from '@open-pencil/scene-graph/transfer'

import { float32Decimal } from '../basics'
import { easingFromAction } from '../slides/motion'
import { guidSchema } from '../slides/schema'

/**
 * Forevector: a record's prototype as the model keeps it. Figma writes enums by name, so a value
 * this does not know reads as unsupported and the saved record keeps it (`write.ts`).
 */

const eventSchema = v.looseObject({
  interactionType: v.optional(v.string()),
  transitionTimeout: v.optional(v.number()),
  interactionDuration: v.optional(v.number()),
  keyTrigger: v.optional(
    v.looseObject({
      keyCodes: v.optional(v.array(v.number())),
      triggerDevice: v.optional(v.string())
    })
  )
})

const actionSchema = v.looseObject({
  connectionType: v.optional(v.string()),
  navigationType: v.optional(v.string()),
  transitionNodeID: v.optional(guidSchema),
  transitionType: v.optional(v.string()),
  transitionDuration: v.optional(v.number()),
  easingType: v.optional(v.string()),
  easingFunction: v.optional(v.array(v.number())),
  transitionShouldSmartAnimate: v.optional(v.boolean()),
  transitionPreserveScroll: v.optional(v.boolean()),
  overlayRelativePosition: v.optional(v.object({ x: v.number(), y: v.number() })),
  connectionURL: v.optional(v.string()),
  openUrlInNewTab: v.optional(v.boolean())
})

const interactionSchema = v.looseObject({
  id: v.optional(guidSchema),
  isDeleted: v.optional(v.boolean()),
  event: v.optional(eventSchema),
  actions: v.optional(v.array(v.unknown()))
})

export type InteractionRecord = v.InferOutput<typeof interactionSchema>

/** Figma's trigger names as the model's: legacy enter and leave read as today's. */
const TRIGGERS: Readonly<Record<string, PrototypeTriggerType>> = {
  ON_CLICK: 'ON_CLICK',
  DRAG: 'ON_DRAG',
  ON_HOVER: 'ON_HOVER',
  ON_PRESS: 'ON_PRESS',
  ON_KEY_DOWN: 'ON_KEY_DOWN',
  MOUSE_ENTER: 'MOUSE_ENTER',
  MOUSE_IN: 'MOUSE_ENTER',
  MOUSE_LEAVE: 'MOUSE_LEAVE',
  MOUSE_OUT: 'MOUSE_LEAVE',
  MOUSE_DOWN: 'MOUSE_DOWN',
  MOUSE_UP: 'MOUSE_UP',
  AFTER_TIMEOUT: 'AFTER_TIMEOUT'
}

const NAVIGATIONS: Readonly<Record<string, PrototypeNavigation>> = {
  NAVIGATE: 'NAVIGATE',
  OVERLAY: 'OVERLAY',
  SWAP: 'SWAP',
  SWAP_STATE: 'CHANGE_TO',
  SCROLL_TO: 'SCROLL_TO'
}

type TransitionStyle = PrototypeTransition['style']

/** Older names Figma still reads, as the styles they play like. */
const LEGACY_STYLES: Readonly<Partial<Record<string, TransitionStyle>>> = {
  FADE: 'DISSOLVE',
  MAGIC_MOVE: 'SMART_ANIMATE',
  SCROLL_ANIMATE: 'DISSOLVE'
}

function isTransitionStyle(name: string): name is TransitionStyle {
  return name !== 'NONE' && (SLIDE_TRANSITION_STYLES as readonly string[]).includes(name)
}

/** A key into a node's interactions: the saved ID, or its place among them. */
export function interactionKey(record: InteractionRecord, index: number): string {
  return record.id ? guidToString(record.id) : `#${index}`
}

/** The model's trigger for a name Figma writes, or undefined for one Tomadora does not run. */
export function modelTrigger(name: string): PrototypeTriggerType | undefined {
  return TRIGGERS[name]
}

/** The interaction a record keeps, or undefined for one deleted or with a trigger not modelled. */
export function parseInteraction(record: unknown): InteractionRecord | undefined {
  const parsed = v.safeParse(interactionSchema, record)
  if (!parsed.success || parsed.output.isDeleted) return undefined
  const type = parsed.output.event?.interactionType ?? 'ON_CLICK'
  return type in TRIGGERS ? parsed.output : undefined
}

function triggerOf(event: InteractionRecord['event']): PrototypeTrigger {
  const type = TRIGGERS[event?.interactionType ?? 'ON_CLICK'] ?? 'ON_CLICK'
  const timed = type === 'AFTER_TIMEOUT' || type.startsWith('MOUSE_')
  const device = event?.keyTrigger?.triggerDevice
  return {
    type,
    delay: timed ? float32Decimal(event?.transitionTimeout ?? 0) : 0,
    device: PROTOTYPE_KEY_DEVICES.find((name) => name === device) ?? 'KEYBOARD',
    keyCodes: type === 'ON_KEY_DOWN' ? [...(event?.keyTrigger?.keyCodes ?? [])] : []
  }
}

function transitionOf(action: v.InferOutput<typeof actionSchema>): PrototypeTransition | null {
  const name = action.transitionType ?? 'INSTANT_TRANSITION'
  const style = LEGACY_STYLES[name] ?? (isTransitionStyle(name) ? name : null)
  if (!style) return null
  return {
    style,
    duration: float32Decimal(action.transitionDuration ?? 0.3),
    easing: easingFromAction(action.easingType, action.easingFunction),
    matchLayers: style !== 'SMART_ANIMATE' && action.transitionShouldSmartAnimate === true
  }
}

function actionOf(record: unknown): PrototypeAction {
  const parsed = v.safeParse(actionSchema, record)
  if (!parsed.success) return { type: 'UNSUPPORTED', kind: 'UNKNOWN' }
  const action = parsed.output
  const connection = action.connectionType ?? 'NONE'
  if (connection === 'BACK') return { type: 'BACK' }
  if (connection === 'CLOSE') return { type: 'CLOSE' }
  if (connection === 'URL')
    return {
      type: 'URL',
      url: action.connectionURL ?? '',
      openInNewTab: action.openUrlInNewTab ?? true
    }
  if (connection !== 'INTERNAL_NODE' && connection !== 'NONE')
    return { type: 'UNSUPPORTED', kind: connection }
  const target = action.transitionNodeID
  return {
    type: 'NODE',
    navigation: NAVIGATIONS[action.navigationType ?? 'NAVIGATE'] ?? 'NAVIGATE',
    destinationId: target && !isUnsetGuid(target) ? guidToString(target) : null,
    transition: transitionOf(action),
    preserveScrollPosition: action.transitionPreserveScroll === true,
    overlayOffset: action.overlayRelativePosition
      ? {
          x: float32Decimal(action.overlayRelativePosition.x),
          y: float32Decimal(action.overlayRelativePosition.y)
        }
      : null
  }
}

/** A saved interaction as the model keeps it, destinations named by the GUIDs saved. */
export function reactionOf(record: InteractionRecord, index: number): PrototypeReaction {
  return {
    id: interactionKey(record, index),
    trigger: triggerOf(record.event),
    actions: (record.actions ?? []).map(actionOf)
  }
}

/** A record's interactions; a slide's are its transition, which the slide keeps instead. */
export function extractReactions(nc: Pick<NodeChange, 'type' | 'prototypeInteractions'>) {
  if (nc.type === 'SLIDE' || !Array.isArray(nc.prototypeInteractions)) return []
  return nc.prototypeInteractions.flatMap((record, index): PrototypeReaction[] => {
    const parsed = parseInteraction(record)
    return parsed ? [reactionOf(parsed, index)] : []
  })
}

const SCROLL_DIRECTIONS = new Set<OverflowDirection>(['NONE', 'HORIZONTAL', 'VERTICAL', 'BOTH'])

export function extractOverflowDirection(value: unknown): OverflowDirection {
  return SCROLL_DIRECTIONS.has(value as OverflowDirection) ? (value as OverflowDirection) : 'NONE'
}

export function extractScrollBehavior(value: unknown): ScrollBehavior {
  if (value === 'FIXED_WHEN_CHILD_OF_SCROLLING_FRAME') return 'FIXED'
  return value === 'STICKY_SCROLLS' ? 'STICKY_SCROLLS' : 'SCROLLS'
}

const flowSchema = v.looseObject({
  name: v.optional(v.string()),
  description: v.optional(v.string()),
  position: v.optional(v.string())
})

export function extractFlowStart(value: unknown): PrototypeFlowStart | null {
  const parsed = v.safeParse(flowSchema, value)
  if (!parsed.success) return null
  const { name = '', description = '', position = '' } = parsed.output
  return { name, description, position }
}

const colorSchema = v.object({ r: v.number(), g: v.number(), b: v.number(), a: v.number() })

/** A colour as a record keeps it, or null when it holds none. */
export function extractColor(value: unknown): Color | null {
  const parsed = v.safeParse(colorSchema, value)
  if (!parsed.success) return null
  const { r, g, b, a } = parsed.output
  return { r: float32Decimal(r), g: float32Decimal(g), b: float32Decimal(b), a: float32Decimal(a) }
}

const OVERLAY_POSITION_NAMES = new Set([
  'CENTER',
  'TOP_LEFT',
  'TOP_CENTER',
  'TOP_RIGHT',
  'BOTTOM_LEFT',
  'BOTTOM_CENTER',
  'BOTTOM_RIGHT',
  'MANUAL'
])

const appearanceSchema = v.looseObject({
  backgroundType: v.optional(v.string()),
  backgroundColor: v.optional(v.unknown())
})

export function extractOverlaySettings(
  nc: Pick<
    NodeChange,
    'overlayPositionType' | 'overlayBackgroundInteraction' | 'overlayBackgroundAppearance'
  >
): PrototypeOverlaySettings | null {
  const { overlayPositionType, overlayBackgroundInteraction, overlayBackgroundAppearance } = nc
  if (
    overlayPositionType === undefined &&
    overlayBackgroundInteraction === undefined &&
    overlayBackgroundAppearance === undefined
  )
    return null
  const appearance = v.safeParse(appearanceSchema, overlayBackgroundAppearance)
  const background =
    appearance.success && appearance.output.backgroundType === 'SOLID_COLOR'
      ? extractColor(appearance.output.backgroundColor)
      : null
  return {
    position: OVERLAY_POSITION_NAMES.has(String(overlayPositionType))
      ? (overlayPositionType as PrototypeOverlaySettings['position'])
      : 'CENTER',
    closeOnClickOutside: overlayBackgroundInteraction === 'CLOSE_ON_CLICK_OUTSIDE',
    background
  }
}

const deviceSchema = v.looseObject({
  type: v.optional(v.picklist(['NONE', 'PRESET', 'CUSTOM', 'PRESENTATION'])),
  size: v.optional(v.object({ x: v.number(), y: v.number() })),
  presetIdentifier: v.optional(v.string()),
  rotation: v.optional(v.picklist(['NONE', 'CCW_90']))
})

export function extractPrototypeDevice(value: unknown): PrototypeDevice | null {
  if (value === undefined) return null
  const parsed = v.safeParse(deviceSchema, value)
  if (!parsed.success) return null
  const { type = 'NONE', size, presetIdentifier = '', rotation = 'NONE' } = parsed.output
  return {
    type,
    size: size ? { x: float32Decimal(size.x), y: float32Decimal(size.y) } : { x: 0, y: 0 },
    presetIdentifier,
    rotation
  }
}

/** The prototype fields a record gives its layer. */
export function extractPrototypeProps(
  nc: NodeChange
): Pick<
  SceneNode,
  | 'reactions'
  | 'flowStartingPoint'
  | 'overflowDirection'
  | 'scrollBehavior'
  | 'overlaySettings'
  | 'prototypeDevice'
  | 'prototypeBackground'
> {
  return {
    reactions: extractReactions(nc),
    flowStartingPoint:
      nc.prototypeStartingPoint === undefined ? null : extractFlowStart(nc.prototypeStartingPoint),
    overflowDirection: extractOverflowDirection(nc.scrollDirection),
    scrollBehavior: extractScrollBehavior(nc.scrollBehavior),
    overlaySettings: extractOverlaySettings(nc),
    prototypeDevice: extractPrototypeDevice(nc.prototypeDevice),
    prototypeBackground: extractColor(nc.prototypeBackgroundColor)
  }
}

/**
 * Points the interactions of layers a load made at the layers their saved GUIDs became. Records
 * name layers by GUID, so this waits until every layer of the load exists.
 */
export function linkReactionDestinations(
  nodes: Iterable<SceneNode>,
  layerOf: (sourceId: string) => string | undefined
): void {
  for (const node of nodes) {
    if (node.reactions.length === 0) continue
    const reactions = remapReactionDestinations(node.reactions, (id) => layerOf(id) ?? id)
    if (reactions !== node.reactions) node.reactions = reactions
  }
}
