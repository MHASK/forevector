import { omit } from 'es-toolkit/object'
import { isEqual } from 'es-toolkit/predicate'

import { guidToString } from '@open-pencil/kiwi/fig/guid'
import type {
  PrototypeAction,
  PrototypeNavigation,
  PrototypeReaction,
  PrototypeTransition,
  PrototypeTrigger,
  PrototypeTriggerType,
  SceneNode
} from '@open-pencil/scene-graph'

import {
  getOrCreateNodeGuid,
  parseGuidOrNull,
  type KiwiNodeChange,
  type SceneNodeToKiwiContext
} from '../export/context'
import { easingActionFields } from '../slides/motion'
import {
  extractFlowStart,
  extractOverflowDirection,
  extractOverlaySettings,
  extractColor,
  extractPrototypeDevice,
  extractScrollBehavior,
  interactionKey,
  modelTrigger,
  parseInteraction,
  reactionOf
} from './read'

/**
 * Forevector: writes a layer's prototype as Figma reads it. What the layer kept from its file is
 * written as it was while the model still says the same, so a file opened and saved keeps every
 * field Tomadora does not model; an edited interaction is written over its saved record.
 */

type Fields = Record<string, unknown>

/** `saved` with `defined`'s fields set, and those `defined` leaves undefined taken out. */
function withFields(saved: Fields | undefined, defined: Fields): Fields {
  const unset = Object.keys(defined).filter((key) => defined[key] === undefined)
  const set = Object.fromEntries(Object.entries(defined).filter(([, value]) => value !== undefined))
  return { ...omit(saved ?? {}, unset), ...set }
}

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const KIWI_TRIGGERS: Readonly<Record<PrototypeTriggerType, string>> = {
  ON_CLICK: 'ON_CLICK',
  ON_DRAG: 'DRAG',
  ON_HOVER: 'ON_HOVER',
  ON_PRESS: 'ON_PRESS',
  ON_KEY_DOWN: 'ON_KEY_DOWN',
  MOUSE_ENTER: 'MOUSE_ENTER',
  MOUSE_LEAVE: 'MOUSE_LEAVE',
  MOUSE_DOWN: 'MOUSE_DOWN',
  MOUSE_UP: 'MOUSE_UP',
  AFTER_TIMEOUT: 'AFTER_TIMEOUT'
}

const KIWI_NAVIGATIONS: Readonly<Record<PrototypeNavigation, string>> = {
  NAVIGATE: 'NAVIGATE',
  OVERLAY: 'OVERLAY',
  SWAP: 'SWAP',
  CHANGE_TO: 'SWAP_STATE',
  SCROLL_TO: 'SCROLL_TO'
}

/** Whether a trigger waits: After delay, or a mouse trigger given a delay. */
function timed(type: PrototypeTriggerType): boolean {
  return type === 'AFTER_TIMEOUT' || type.startsWith('MOUSE_')
}

function eventRecord(trigger: PrototypeTrigger, saved: unknown): Fields {
  const previous = isFields(saved) ? saved : undefined
  // A legacy name the file used for the same trigger stays.
  const savedType = previous?.interactionType
  const sameTrigger = typeof savedType === 'string' && modelTrigger(savedType) === trigger.type
  return withFields(previous, {
    interactionType: sameTrigger ? savedType : KIWI_TRIGGERS[trigger.type],
    transitionTimeout: timed(trigger.type) ? trigger.delay : undefined,
    keyTrigger:
      trigger.type === 'ON_KEY_DOWN'
        ? { keyCodes: [...trigger.keyCodes], triggerDevice: trigger.device }
        : undefined
  })
}

function transitionFields(
  transition: PrototypeTransition | null,
  navigation: PrototypeNavigation
): Fields {
  if (!transition) return { transitionType: 'INSTANT_TRANSITION' }
  const fields: Fields = {
    // Figma animates a scroll with its own transition type.
    transitionType: navigation === 'SCROLL_TO' ? 'SCROLL_ANIMATE' : transition.style,
    transitionDuration: transition.duration,
    easingFunction: undefined,
    ...easingActionFields(transition.easing)
  }
  if (transition.style !== 'SMART_ANIMATE')
    fields.transitionShouldSmartAnimate = transition.matchLayers ? true : undefined
  return fields
}

function actionRecord(
  context: SceneNodeToKiwiContext,
  action: PrototypeAction,
  saved: unknown,
  localIdCounter: { value: number }
): Fields[] {
  const previous = isFields(saved) ? saved : undefined
  if (action.type === 'UNSUPPORTED') return previous ? [previous] : []
  const connectionType = action.type === 'NODE' ? 'INTERNAL_NODE' : action.type
  // A saved action of another kind gives this one nothing.
  const savedKind = previous?.connectionType ?? 'NONE'
  const base =
    savedKind === connectionType || (connectionType === 'INTERNAL_NODE' && savedKind === 'NONE')
      ? previous
      : undefined
  if (action.type === 'BACK' || action.type === 'CLOSE')
    return [withFields(base, { connectionType })]
  if (action.type === 'URL')
    return [
      withFields(base, {
        connectionType,
        connectionURL: action.url,
        openUrlInNewTab: action.openInNewTab
      })
    ]
  const destination = action.destinationId
  const guid = destination
    ? (getOrCreateNodeGuid(context, destination, localIdCounter) ?? parseGuidOrNull(destination))
    : null
  return [
    withFields(base, {
      connectionType,
      navigationType: KIWI_NAVIGATIONS[action.navigation],
      transitionNodeID: guid ?? undefined,
      ...transitionFields(action.transition, action.navigation),
      transitionPreserveScroll: action.preserveScrollPosition ? true : undefined,
      overlayRelativePosition: action.overlayOffset ? { ...action.overlayOffset } : undefined
    })
  ]
}

function interactionRecord(
  context: SceneNodeToKiwiContext,
  reaction: PrototypeReaction,
  saved: Fields | undefined,
  localIdCounter: { value: number }
): Fields {
  const savedActions = Array.isArray(saved?.actions) ? saved.actions : []
  return {
    ...saved,
    id: saved?.id ??
      parseGuidOrNull(reaction.id) ?? { sessionID: 1, localID: localIdCounter.value++ },
    event: eventRecord(reaction.trigger, saved?.event),
    actions: reaction.actions.flatMap((action, index) =>
      actionRecord(context, action, savedActions[index], localIdCounter)
    ),
    isDeleted: false,
    stateManagementVersion: saved?.stateManagementVersion ?? 1
  }
}

/** The model's reactions with their destinations named by the GUIDs they are written with. */
function reactionsByGuid(
  context: SceneNodeToKiwiContext,
  reactions: readonly PrototypeReaction[],
  localIdCounter: { value: number }
): PrototypeReaction[] {
  return reactions.map((reaction) => ({
    ...reaction,
    actions: reaction.actions.map((action) => {
      if (action.type !== 'NODE' || !action.destinationId) return action
      const guid = getOrCreateNodeGuid(context, action.destinationId, localIdCounter)
      return guid ? { ...action, destinationId: guidToString(guid) } : action
    })
  }))
}

function writeInteractions(
  context: SceneNodeToKiwiContext,
  node: SceneNode,
  nc: KiwiNodeChange,
  localIdCounter: { value: number }
): void {
  const saved: unknown[] = Array.isArray(nc.prototypeInteractions) ? nc.prototypeInteractions : []
  const modelled = saved.flatMap((record, index) => {
    const parsed = parseInteraction(record)
    return parsed ? [{ key: interactionKey(parsed, index), record: parsed, index }] : []
  })
  const current = reactionsByGuid(context, node.reactions, localIdCounter)
  // What the file keeps and the model still says is written as it was.
  if (
    isEqual(
      modelled.map(({ record, index }) => reactionOf(record, index)),
      current
    )
  )
    return
  const byKey = new Map(modelled.map((entry) => [entry.key, entry.record]))
  const modelledIndexes = new Set(modelled.map(({ index }) => index))
  const interactions: unknown[] = [
    // Deleted interactions and triggers Tomadora does not run stay as the file has them.
    ...saved.filter((_, index) => !modelledIndexes.has(index)),
    ...node.reactions.map((reaction) =>
      interactionRecord(context, reaction, byKey.get(reaction.id), localIdCounter)
    )
  ]
  if (interactions.length > 0) nc.prototypeInteractions = interactions
  else delete nc.prototypeInteractions
}

/** Sets a field to what `record` gives unless the model says what the record holds already. */
function writeField<T>(
  nc: KiwiNodeChange,
  key: string,
  value: T,
  saved: T,
  record: (value: T) => unknown
): void {
  if (isEqual(value, saved)) return
  const written = record(value)
  if (written === undefined) Reflect.deleteProperty(nc, key)
  else nc[key] = written
}

/** Writes a layer's prototype: its interactions, scrolling, flow, overlay and device. */
export function serializePrototype(
  context: SceneNodeToKiwiContext,
  node: SceneNode,
  nc: KiwiNodeChange,
  localIdCounter: { value: number }
): void {
  // A slide's interactions are its transition (`serializeSlide`).
  if (node.type !== 'SLIDE') writeInteractions(context, node, nc, localIdCounter)
  writeField(
    nc,
    'scrollDirection',
    node.overflowDirection,
    extractOverflowDirection(nc.scrollDirection),
    (direction) => (direction === 'NONE' ? undefined : direction)
  )
  writeField(
    nc,
    'scrollBehavior',
    node.scrollBehavior,
    extractScrollBehavior(nc.scrollBehavior),
    (behavior) => {
      if (behavior === 'SCROLLS') return undefined
      return behavior === 'FIXED' ? 'FIXED_WHEN_CHILD_OF_SCROLLING_FRAME' : behavior
    }
  )
  writeField(
    nc,
    'prototypeStartingPoint',
    node.flowStartingPoint,
    nc.prototypeStartingPoint === undefined ? null : extractFlowStart(nc.prototypeStartingPoint),
    (flow) => (flow ? { ...flow } : undefined)
  )
  const overlay = node.overlaySettings
  if (!isEqual(overlay, extractOverlaySettings(nc))) {
    if (overlay) {
      nc.overlayPositionType = overlay.position
      nc.overlayBackgroundInteraction = overlay.closeOnClickOutside
        ? 'CLOSE_ON_CLICK_OUTSIDE'
        : 'NONE'
      nc.overlayBackgroundAppearance = overlay.background
        ? { backgroundType: 'SOLID_COLOR', backgroundColor: { ...overlay.background } }
        : { backgroundType: 'NONE' }
    } else {
      delete nc.overlayPositionType
      delete nc.overlayBackgroundInteraction
      delete nc.overlayBackgroundAppearance
    }
  }
  writeDeviceFields(node, nc)
}

/** A page's device and background, which only pages keep. */
function writeDeviceFields(node: SceneNode, nc: KiwiNodeChange): void {
  writeField(
    nc,
    'prototypeDevice',
    node.prototypeDevice,
    extractPrototypeDevice(nc.prototypeDevice),
    (device) =>
      device
        ? {
            type: device.type,
            size: { ...device.size },
            ...(device.presetIdentifier && { presetIdentifier: device.presetIdentifier }),
            rotation: device.rotation
          }
        : undefined
  )
  writeField(
    nc,
    'prototypeBackgroundColor',
    node.prototypeBackground,
    extractColor(nc.prototypeBackgroundColor),
    (color) => (color ? { ...color } : undefined)
  )
}

/**
 * Writes a page's prototype device and background on its canvas record, which the export builds
 * apart from layers; what the page kept from its file stays as it was while the model agrees.
 */
export function serializePagePrototype(page: SceneNode, nc: KiwiNodeChange): void {
  const raw = page.source.fig.rawNodeFields
  for (const key of ['prototypeDevice', 'prototypeBackgroundColor'])
    if (key in raw) nc[key] = structuredClone(raw[key])
  writeDeviceFields(page, nc)
}
