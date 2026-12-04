/**
 * Forevector: drag to move, driven by pointer events instead of HTML5 drag and drop: a Vue port
 * of Aura's `use-pointer-drag.ts` (aura-shell `components/ui/use-pointer-drag.ts`), the same
 * rules in Vue's terms.
 *
 * The desktop app runs with Tauri's native drag-drop handler on, the only way a file dropped from
 * the Finder arrives with its path. On macOS that handler claims every drag before WebKit sees it,
 * so the page gets no `dragenter`, `dragover` or `drop` for an in-page drag either, and WebKit
 * swallows the `click` on an element it started a drag from. Pointer events come through the web
 * view's ordinary mouse handling, so a move built on them behaves the same in the desktop app as
 * in a browser. Nothing here is `draggable`, so no native drag session starts.
 *
 * A press becomes a drag once it has moved a few pixels; a press that does not clicks as usual.
 * While dragging, a copy of the pressed element follows the pointer, the target under it is
 * reported as `over`, and releasing there calls `onDrop`. Escape, or releasing anywhere else,
 * cancels. The click a drag's release would produce is swallowed, so dropping a button does not
 * press it.
 *
 * Sources and targets meet through a scope. `usePointerDrag` makes one for a list that keeps its
 * sources and targets together; a drag that crosses components names a shared scope, marks its
 * targets with `dropTarget`, and any component follows it with `usePointerDragState`.
 */
import { matchesKeyboardEvent } from '@tanstack/hotkeys'
import {
  computed,
  getCurrentScope,
  onScopeDispose,
  shallowRef,
  toValue,
  type ComputedRef,
  type MaybeRefOrGetter
} from 'vue'

/** How far a press has to travel, in CSS pixels, before it is a drag. */
export const DRAG_THRESHOLD = 4

export interface DragPoint {
  x: number
  y: number
}

/** Whether a press that started at `start` and is now at `now` has become a drag. */
export function isDragMove(start: DragPoint, now: DragPoint, threshold = DRAG_THRESHOLD): boolean {
  return Math.hypot(now.x - start.x, now.y - start.y) >= threshold
}

/** The node shape the target lookup walks: enough of an element to test. */
export interface DropNode {
  dataset?: DOMStringMap
  parentElement: DropNode | null
}

/**
 * The nearest element `node` sits in that is marked as a target of the drag `scope`. A release
 * over a target's child lands on the target, and a target of another list is never hit.
 */
export function dropNodeFrom<N extends DropNode>(node: N | null, scope: string): N | undefined {
  for (let at: DropNode | null = node; at; at = at.parentElement) {
    // The walk starts at an `N` and only climbs to elements of the same document.
    if (at.dataset?.pointerDropScope === scope) return at as N
  }
  return undefined
}

/** The name of the target `node` sits in for the drag `scope`, or undefined. */
export function dropTargetFrom(node: DropNode | null, scope: string): string | undefined {
  return dropNodeFrom(node, scope)?.dataset?.pointerDrop
}

/** Attributes that make an element the target named `key` for drags in `scope`. */
export function dropTarget(
  scope: string,
  key: string
): { 'data-pointer-drop-scope': string; 'data-pointer-drop': string } {
  return { 'data-pointer-drop-scope': scope, 'data-pointer-drop': key }
}

/** Where the pointer is during a drag, and the target element under it, if any. */
export interface DragAt extends DragPoint {
  element?: HTMLElement
}

/** Where a drag was released: on a target, so the element is always there. */
export interface DropAt extends DragPoint {
  element: HTMLElement
}

/** The drag in progress; there is one pointer, so at most one. */
interface Active {
  scope: string
  item: unknown
  over: string | undefined
}
const active = shallowRef<Active>()

export interface DragState<T> {
  /** The item being dragged in this scope, once a press has become a drag. */
  dragged: ComputedRef<T | undefined>
  /** The target in this scope under the pointer while dragging. */
  over: ComputedRef<string | undefined>
}

/** The drag in `scope`, from any component: a target can light up as a source is carried over it. */
export function usePointerDragState<T>(scope: MaybeRefOrGetter<string>): DragState<T> {
  const now = computed(() => (active.value?.scope === toValue(scope) ? active.value : undefined))
  return {
    // The scope's sources all carry `T`; the drag holds it as `unknown` to stay one for all scopes.
    dragged: computed(() => now.value?.item as T | undefined),
    over: computed(() => now.value?.over)
  }
}

/** Controls inside a source that keep their own click, such as a card's remove button. */
const OWN_PRESS =
  "button, a[href], input, select, textarea, [role='button'], [contenteditable='true']"

/**
 * The picture that follows the pointer: a copy of the pressed element, kept beside it so the same
 * rules style it, fixed over where it was.
 */
function lift(source: HTMLElement): { move: (dx: number, dy: number) => void; drop: () => void } {
  const rect = source.getBoundingClientRect()
  const ghost = source.cloneNode(true)
  if (!(ghost instanceof HTMLElement)) return { move: () => undefined, drop: () => undefined }
  ghost.removeAttribute('id')
  for (const named of ghost.querySelectorAll('[id]')) named.removeAttribute('id')
  ghost.setAttribute('aria-hidden', 'true')
  ghost.inert = true
  Object.assign(ghost.style, {
    position: 'fixed',
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    margin: '0',
    boxSizing: 'border-box',
    pointerEvents: 'none',
    opacity: '0.8',
    zIndex: '2147483647'
  })
  ;(source.parentElement ?? document.body).append(ghost)
  // A transformed ancestor makes `fixed` relative to itself rather than the window: measure where
  // the copy landed and correct once.
  const placed = ghost.getBoundingClientRect()
  ghost.style.left = `${2 * rect.left - placed.left}px`
  ghost.style.top = `${2 * rect.top - placed.top}px`
  return {
    move: (dx, dy) => {
      ghost.style.transform = `translate(${dx}px, ${dy}px)`
    },
    drop: () => ghost.remove()
  }
}

export interface PointerDragOptions<T> {
  /** Where the targets this drag can land on are marked. */
  scope: string
  /** What is being carried. */
  item: T
  /** Runs on every move once the press is a drag, with the target under the pointer. */
  onMove?: (key: string | undefined, at: DragAt) => void
  /** Runs when the drag is released over a target. */
  onDrop: (key: string, at: DropAt) => void
}

/** The press or drag being followed, so a new press replaces it. */
let abandon: (() => void) | undefined

/** What a declined press returns: there is nothing to abandon. */
const none = (): void => undefined

/**
 * Follows a press on `event.currentTarget`: if it travels far enough it is a drag of `item`,
 * otherwise it is left to click. Call it from `pointerdown`. Returns a function that abandons the
 * press or drag, for a source that goes away mid-drag.
 */
export function startPointerDrag<T>(
  event: PointerEvent,
  { scope, item, onMove, onDrop }: PointerDragOptions<T>
): () => void {
  if (event.button !== 0 || !event.isPrimary) return none
  const pressed = event.currentTarget
  if (!(pressed instanceof HTMLElement)) return none
  const element: HTMLElement = pressed
  const own = event.target instanceof Element ? event.target.closest(OWN_PRESS) : null
  if (own && own !== element && element.contains(own)) return none
  abandon?.()
  const start = { x: event.clientX, y: event.clientY }
  const pointer = event.pointerId
  let ghost: ReturnType<typeof lift> | undefined
  let hovered: string | undefined
  const at = (x: number, y: number) => {
    const under = document.elementFromPoint(x, y)
    const node = dropNodeFrom(under instanceof HTMLElement ? under : null, scope)
    return { key: node?.dataset.pointerDrop, element: node }
  }
  const refuse = (e: Event) => e.preventDefault()
  const finish = () => {
    window.removeEventListener('pointermove', move, true)
    window.removeEventListener('pointerup', up, true)
    window.removeEventListener('pointercancel', finish, true)
    window.removeEventListener('keydown', key, true)
    window.removeEventListener('dragstart', refuse, true)
    window.removeEventListener('selectstart', refuse, true)
    ghost?.drop()
    if (element.hasPointerCapture(pointer)) element.releasePointerCapture(pointer)
    if (ghost) active.value = undefined
    ghost = undefined
    if (abandon === finish) abandon = undefined
  }
  function move(e: PointerEvent) {
    if (e.pointerId !== pointer) return
    const now = { x: e.clientX, y: e.clientY }
    if (!ghost) {
      if (!isDragMove(start, now)) return
      ghost = lift(element)
      window.addEventListener('selectstart', refuse, true)
      window.getSelection()?.removeAllRanges()
      try {
        element.setPointerCapture(pointer)
      } catch (error) {
        // The pointer is already gone; `up` or `cancel` will finish.
        console.warn('[drag] pointer capture refused', error)
      }
      active.value = { scope, item, over: undefined }
    }
    ghost.move(now.x - start.x, now.y - start.y)
    const target = at(now.x, now.y)
    if (target.key !== hovered) {
      hovered = target.key
      active.value = { scope, item, over: target.key }
    }
    onMove?.(target.key, { ...now, element: target.element })
  }
  function up(e: PointerEvent) {
    if (e.pointerId !== pointer) return
    const dropped = ghost ? at(e.clientX, e.clientY) : undefined
    const wasDrag = Boolean(ghost)
    finish()
    if (!wasDrag) return
    // The release still produces a click on the pressed element; it belongs to the drag.
    const swallow = (click: MouseEvent) => {
      click.preventDefault()
      click.stopPropagation()
    }
    window.addEventListener('click', swallow, true)
    setTimeout(() => window.removeEventListener('click', swallow, true), 0)
    if (dropped?.key !== undefined && dropped.element) {
      onDrop(dropped.key, { x: e.clientX, y: e.clientY, element: dropped.element })
    }
  }
  function key(e: KeyboardEvent) {
    if (!ghost || !matchesKeyboardEvent(e, 'Escape')) return
    e.preventDefault()
    e.stopPropagation()
    finish()
  }
  window.addEventListener('pointermove', move, true)
  window.addEventListener('pointerup', up, true)
  window.addEventListener('pointercancel', finish, true)
  window.addEventListener('keydown', key, true)
  window.addEventListener('dragstart', refuse, true)
  abandon = finish
  return finish
}

export interface PointerDrag<T> extends DragState<T> {
  /** Listeners for an element that can be picked up as `item`: `v-on="drag.source(item)"`. */
  source: (item: T) => { pointerdown: (event: PointerEvent) => void }
  /** Attributes for an element `item` can be dropped on, named `key`: `v-bind="drag.target(key)"`. */
  target: (key: string) => { 'data-pointer-drop-scope': string; 'data-pointer-drop': string }
}

export interface UsePointerDragOptions<T> {
  /** A scope shared with targets in other components; one of this list's own by default. */
  scope?: string
  /** Runs on every move during a drag, with the target under the pointer. */
  onMove?: (item: T, key: string | undefined, at: DragAt) => void
}

/** Numbers each list's own scope; Vue's `useId` needs a component, and a list may have none. */
let scopes = 0

/** Drags `T`s onto named targets; `onDrop(item, key, at)` runs when one is released on a target. */
export function usePointerDrag<T>(
  onDrop: (item: T, key: string, at: DropAt) => void,
  options: UsePointerDragOptions<T> = {}
): PointerDrag<T> {
  const scope = options.scope ?? `pointer-drag-${++scopes}`
  let end: (() => void) | undefined
  if (getCurrentScope()) onScopeDispose(() => end?.())
  const { dragged, over } = usePointerDragState<T>(scope)

  return {
    dragged,
    over,
    source: (item) => ({
      pointerdown: (event) => {
        const finish = startPointerDrag(event, {
          scope,
          item,
          onMove: (key, at) => options.onMove?.(item, key, at),
          onDrop: (key, at) => onDrop(item, key, at)
        })
        // A press this source declines (one on its own button, say) can reach it after a handle
        // already lifted it; keep that drag's cancel rather than trade it for one that cancels
        // nothing.
        if (finish !== none) end = finish
      }
    }),
    target: (key) => dropTarget(scope, key)
  }
}
