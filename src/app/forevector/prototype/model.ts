import type {
  PrototypeAction,
  PrototypeNavigation,
  PrototypeReaction,
  PrototypeTransition,
  PrototypeTrigger,
  PrototypeTriggerType,
  SceneGraph,
  SceneNode
} from '@open-pencil/scene-graph'
import {
  transitionDirection,
  transitionKind,
  transitionStyle,
  type MotionDirection,
  type SlideTransitionKind
} from '@open-pencil/scene-graph/slides'
import { easingPreset } from '@open-pencil/scene-graph/variables'

/**
 * Forevector: a layer's prototype as the Prototype tab and the canvas edit it. Every function
 * here is pure: it takes reactions or a graph and gives new values, which the caller writes back
 * in one undo step.
 */

/** What an action does, as the panel's Action menu lists it. */
export type ActionKind =
  | 'NAVIGATE'
  | 'BACK'
  | 'SCROLL_TO'
  | 'URL'
  | 'OVERLAY'
  | 'SWAP'
  | 'CLOSE'
  | 'CHANGE_TO'
  | 'UNSUPPORTED'

export const ACTION_KINDS = [
  'NAVIGATE',
  'CHANGE_TO',
  'BACK',
  'SCROLL_TO',
  'URL',
  'OVERLAY',
  'SWAP',
  'CLOSE'
] as const satisfies readonly ActionKind[]

/** A transition as the Animation menu lists it: Instant, or a slide transition's kind. */
export type AnimationKind = 'INSTANT' | Exclude<SlideTransitionKind, 'NONE'>

export const ANIMATION_KINDS = [
  'INSTANT',
  'DISSOLVE',
  'SMART_ANIMATE',
  'MOVE_IN',
  'MOVE_OUT',
  'PUSH',
  'SLIDE_IN',
  'SLIDE_OUT'
] as const satisfies readonly AnimationKind[]

/** The triggers the Trigger menu lists, in Figma's order. */
export const TRIGGER_KINDS = [
  'ON_CLICK',
  'ON_DRAG',
  'ON_HOVER',
  'ON_PRESS',
  'ON_KEY_DOWN',
  'MOUSE_ENTER',
  'MOUSE_LEAVE',
  'MOUSE_DOWN',
  'MOUSE_UP',
  'AFTER_TIMEOUT'
] as const satisfies readonly PrototypeTriggerType[]

/** Figma's default wait for After delay, in seconds. */
export const DEFAULT_DELAY = 0.8
/** A new animated transition's length, in seconds. */
export const DEFAULT_DURATION = 0.3

/** Whether a trigger waits before it fires, and so shows a delay. */
export function triggerWaits(type: PrototypeTriggerType): boolean {
  return type === 'AFTER_TIMEOUT' || type.startsWith('MOUSE_')
}

export function newTrigger(type: PrototypeTriggerType = 'ON_CLICK'): PrototypeTrigger {
  return {
    type,
    delay: type === 'AFTER_TIMEOUT' ? DEFAULT_DELAY : 0,
    device: 'KEYBOARD',
    keyCodes: []
  }
}

/** The trigger turned into another, keeping a delay or keys where the new one has them. */
export function changeTrigger(
  trigger: PrototypeTrigger,
  type: PrototypeTriggerType
): PrototypeTrigger {
  const fresh = newTrigger(type)
  return {
    ...fresh,
    delay: triggerWaits(type) && triggerWaits(trigger.type) ? trigger.delay : fresh.delay,
    device: trigger.device,
    keyCodes: type === 'ON_KEY_DOWN' ? [...trigger.keyCodes] : []
  }
}

/** An action that goes to a layer: to a frame, an overlay, a scroll position or a variant. */
export type NodeAction = Extract<PrototypeAction, { type: 'NODE' }>

export function nodeAction(
  navigation: PrototypeNavigation,
  destinationId: string | null
): NodeAction {
  return {
    type: 'NODE',
    navigation,
    destinationId,
    transition: null,
    preserveScrollPosition: false,
    overlayOffset: null
  }
}

function reactionId(): string {
  return `reaction-${crypto.randomUUID()}`
}

/** A new interaction: On click navigating to `destinationId`, or to nothing yet. */
export function newReaction(destinationId: string | null = null): PrototypeReaction {
  return {
    id: reactionId(),
    trigger: newTrigger(),
    actions: [nodeAction('NAVIGATE', destinationId)]
  }
}

export function actionKind(action: PrototypeAction): ActionKind {
  return action.type === 'NODE' ? action.navigation : action.type
}

/** The action turned into another kind, keeping its destination and transition where it can. */
export function changeActionKind(action: PrototypeAction, kind: ActionKind): PrototypeAction {
  if (kind === actionKind(action)) return action
  if (kind === 'BACK' || kind === 'CLOSE') return { type: kind }
  if (kind === 'URL') return { type: 'URL', url: '', openInNewTab: true }
  if (kind === 'UNSUPPORTED') return action
  const previous = action.type === 'NODE' ? action : null
  // A frame named for one kind is no destination for scrolling or a variant swap.
  const keepsDestination = previous !== null && sameDestinationFamily(previous.navigation, kind)
  return {
    ...nodeAction(kind, keepsDestination ? previous.destinationId : null),
    transition: previous?.transition ?? null
  }
}

function sameDestinationFamily(a: PrototypeNavigation, b: PrototypeNavigation): boolean {
  const frames = new Set<PrototypeNavigation>(['NAVIGATE', 'OVERLAY', 'SWAP'])
  return a === b || (frames.has(a) && frames.has(b))
}

export function animationKind(transition: PrototypeTransition | null): AnimationKind {
  if (!transition) return 'INSTANT'
  const kind = transitionKind(transition.style)
  return kind === 'NONE' ? 'INSTANT' : kind
}

export function animationDirection(transition: PrototypeTransition | null): MotionDirection | null {
  return transition ? transitionDirection(transition.style) : null
}

/** The transition as another kind, keeping its direction, timing and easing. */
export function changeAnimation(
  transition: PrototypeTransition | null,
  kind: AnimationKind
): PrototypeTransition | null {
  if (kind === 'INSTANT') return null
  const direction = animationDirection(transition) ?? 'LEFT'
  const style = transitionStyle(kind, direction)
  if (style === 'NONE') return null
  return {
    style,
    duration: transition?.duration ?? DEFAULT_DURATION,
    easing: transition?.easing ?? easingPreset('OUT_CUBIC'),
    matchLayers: transition?.matchLayers ?? false
  }
}

export function changeDirection(
  transition: PrototypeTransition,
  direction: MotionDirection
): PrototypeTransition {
  const style = transitionStyle(transitionKind(transition.style), direction)
  return style === 'NONE' ? transition : { ...transition, style }
}

/** The reactions with one replaced. */
export function replaceReaction(
  reactions: readonly PrototypeReaction[],
  id: string,
  change: (reaction: PrototypeReaction) => PrototypeReaction
): PrototypeReaction[] {
  return reactions.map((reaction) => (reaction.id === id ? change(reaction) : reaction))
}

/** The reaction with its first action replaced. */
export function replaceAction(
  reaction: PrototypeReaction,
  index: number,
  change: (action: PrototypeAction) => PrototypeAction
): PrototypeReaction {
  return {
    ...reaction,
    actions: reaction.actions.map((action, at) => (at === index ? change(action) : action))
  }
}

/** The reactions with the action at `index` of reaction `id` gone, and the reaction if it was its last. */
export function removeAction(
  reactions: readonly PrototypeReaction[],
  id: string,
  index: number
): PrototypeReaction[] {
  return reactions.flatMap((reaction) => {
    if (reaction.id !== id) return [reaction]
    const actions = reaction.actions.filter((_, at) => at !== index)
    return actions.length > 0 ? [{ ...reaction, actions }] : []
  })
}

/** The layers a page's frames sit on: the page itself and the sections on it, nested too. */
function frameHolders(graph: SceneGraph, pageId: string): SceneNode[] {
  const holders: SceneNode[] = []
  const visit = (id: string) => {
    const node = graph.getNode(id)
    if (!node) return
    holders.push(node)
    for (const child of graph.getChildren(id)) if (child.type === 'SECTION') visit(child.id)
  }
  visit(pageId)
  return holders
}

const FRAME_TYPES = new Set(['FRAME', 'COMPONENT', 'COMPONENT_SET', 'INSTANCE'])

/** A page's top-level frames, which a prototype navigates between, sections opened. */
export function topLevelFrames(graph: SceneGraph, pageId: string): SceneNode[] {
  return frameHolders(graph, pageId).flatMap((holder) =>
    graph.getChildren(holder.id).filter((child) => FRAME_TYPES.has(child.type) && child.visible)
  )
}

/** Whether a layer is a frame at the top of its page or a section, as flows start from. */
export function isTopLevelFrame(graph: SceneGraph, node: SceneNode): boolean {
  if (!FRAME_TYPES.has(node.type) || !node.parentId) return false
  const parent = graph.getNode(node.parentId)
  return parent?.type === 'CANVAS' || parent?.type === 'SECTION'
}

/** The top-level frame a layer sits in, or the layer itself when it is one. */
export function topLevelFrameOf(graph: SceneGraph, id: string): SceneNode | null {
  for (let node = graph.getNode(id); node; node = graph.getNode(node.parentId)) {
    if (isTopLevelFrame(graph, node)) return node
    if (!node.parentId) return null
  }
  return null
}

/** The page a layer is on. */
export function pageOf(graph: SceneGraph, id: string): SceneNode | null {
  for (let node = graph.getNode(id); node; node = graph.getNode(node.parentId)) {
    if (node.type === 'CANVAS') return node
    if (!node.parentId) return null
  }
  return null
}

/** The variants an instance can change to: the other components of its main's set. */
export function variantsOf(graph: SceneGraph, node: SceneNode): SceneNode[] {
  const main = node.type === 'INSTANCE' ? graph.getMainComponent(node.id) : node
  if (main?.type !== 'COMPONENT') return []
  const set = main.parentId ? graph.getNode(main.parentId) : null
  if (set?.type !== 'COMPONENT_SET') return []
  return graph.getChildren(set.id).filter((child) => child.type === 'COMPONENT')
}

/** The layers a Scroll to action can go to: those inside the layer's top-level frame. */
export function scrollTargetsOf(graph: SceneGraph, node: SceneNode): SceneNode[] {
  const frame = topLevelFrameOf(graph, node.id)
  if (!frame) return []
  const out: SceneNode[] = []
  const visit = (id: string) => {
    for (const child of graph.getChildren(id)) {
      out.push(child)
      visit(child.id)
    }
  }
  visit(frame.id)
  return out
}

/** The layers an action of `kind` on `node` can go to, in the order a menu lists them. */
export function destinationsFor(graph: SceneGraph, node: SceneNode, kind: ActionKind): SceneNode[] {
  if (kind === 'SCROLL_TO') return scrollTargetsOf(graph, node)
  if (kind === 'CHANGE_TO') return variantsOf(graph, node)
  if (kind !== 'NAVIGATE' && kind !== 'OVERLAY' && kind !== 'SWAP') return []
  const page = pageOf(graph, node.id)
  return page ? topLevelFrames(graph, page.id) : []
}

/** Flow starting points on a page, in the order their keys sort, then by name. */
export function flowsOn(graph: SceneGraph, pageId: string): SceneNode[] {
  return topLevelFrames(graph, pageId)
    .filter((frame) => frame.flowStartingPoint)
    .sort((a, b) => {
      const pa = a.flowStartingPoint?.position ?? ''
      const pb = b.flowStartingPoint?.position ?? ''
      if (pa !== pb) return pa < pb ? -1 : 1
      return (a.flowStartingPoint?.name ?? '').localeCompare(b.flowStartingPoint?.name ?? '')
    })
}

/** An order key that sorts after every key given, for a new flow. */
export function nextFlowPosition(positions: readonly string[]): string {
  const last = [...positions].sort().at(-1) ?? ''
  return `${last}a`
}
