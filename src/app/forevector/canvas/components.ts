/**
 * Components on the canvas, made the way Figma makes them. Any element becomes one (⌥⌘K). Its
 * variants are copies placed after it that share its name and differ in their state, and together
 * they are its set. The Brand view's Components page lists them. Written as `data-fv-component`
 * and `data-fv-state`, so the artboard's file says it plainly. An element without a state is the
 * component's default.
 */
import { computed } from 'vue'

import { freeName } from './brand/variables'
import { layerKind } from './inspect'
import {
  boardSpec,
  boardTop,
  commit,
  project,
  revision,
  select,
  selectedBoard,
  selectedElement,
  type Rect
} from './state'

export const COMPONENT = 'data-fv-component'
export const STATE = 'data-fv-state'

/** The first variant's state, as Figma names it. */
const DEFAULT_STATE = 'Default'

export function componentName(element: Element | null | undefined): string {
  return element?.getAttribute(COMPONENT) ?? ''
}

export function stateName(element: Element | null | undefined): string {
  return element?.getAttribute(STATE) ?? ''
}

/** The elements of the same artboard that are variants of the element's component, in order. */
export function variantsOf(element: Element): Element[] {
  const name = componentName(element)
  if (!name) return []
  return [...element.ownerDocument.querySelectorAll(`[${COMPONENT}]`)].filter(
    (each) => each.getAttribute(COMPONENT) === name
  )
}

/** Whether the component has variants: a state of its own, or another element sharing its name. */
export function hasVariants(element: Element): boolean {
  return stateName(element) !== '' || variantsOf(element).length > 1
}

/** Every component name in the project's artboards. */
function componentNames(): Set<string> {
  const names = new Set<string>()
  for (const board of Object.keys(project.value?.manifest.boards ?? {})) {
    const doc = boardTop(board).at(0)?.ownerDocument
    for (const element of doc?.querySelectorAll(`[${COMPONENT}]`) ?? []) {
      names.add(element.getAttribute(COMPONENT) ?? '')
    }
  }
  return names
}

const TAG_NAMES: Record<string, string> = {
  button: 'Button',
  a: 'Link',
  img: 'Image',
  input: 'Input',
  select: 'Select',
  textarea: 'Text field',
  nav: 'Navigation',
  header: 'Header',
  footer: 'Footer',
  ul: 'List',
  ol: 'List',
  li: 'List item'
}

function titleCase(name: string): string {
  const words = name.replaceAll(/[-_]+/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** What a new component made from the element is called: its label, its role, or its class. */
function suggestedName(element: Element): string {
  const label = element.getAttribute('aria-label')?.trim()
  if (label) return titleCase(label)
  if (TAG_NAMES[element.localName]) return TAG_NAMES[element.localName]
  const firstClass = element.classList[0]
  if (firstClass) return titleCase(firstClass)
  return layerKind(element)
}

/** Makes the selected element a component (⌥⌘K), named after what it is. */
export function createComponent(): void {
  const element = selectedElement.value
  const board = selectedBoard.value
  if (!element || !board || componentName(element)) return
  element.setAttribute(COMPONENT, freeName(componentNames(), suggestedName(element), ' '))
  commit(board)
}

/** Takes the component off the selected element: it stays as it is, a plain layer again. */
export function removeComponent(): void {
  const element = selectedElement.value
  const board = selectedBoard.value
  if (!element || !board || !componentName(element)) return
  element.removeAttribute(COMPONENT)
  element.removeAttribute(STATE)
  commit(board)
}

/** Renames the component, every variant of it on the artboard with it, as renaming a set does. */
export function renameComponent(to: string): void {
  const element = selectedElement.value
  const board = selectedBoard.value
  const name = to.trim()
  if (!element || !board || !name) return
  for (const variant of variantsOf(element)) variant.setAttribute(COMPONENT, name)
  commit(board)
}

export function setStateName(to: string): void {
  const element = selectedElement.value
  const board = selectedBoard.value
  if (!element || !board) return
  const state = to.trim()
  if (state) element.setAttribute(STATE, state)
  else element.removeAttribute(STATE)
  commit(board)
}

function nextVariant(states: Set<string>): string {
  let n = 2
  while (states.has(`Variant${n}`)) n++
  return `Variant${n}`
}

/**
 * Adds a variant of the selected component after the last one, as Figma adds one to the set, and
 * selects it. The first variant is named Default; the new one VariantN. One placed absolutely
 * goes below the last, 20px apart.
 */
export function addVariant(): void {
  const element = selectedElement.value
  const board = selectedBoard.value
  if (!element || !board || !componentName(element)) return
  const variants = variantsOf(element)
  for (const variant of variants) {
    if (!stateName(variant)) variant.setAttribute(STATE, DEFAULT_STATE)
  }
  const last = (variants.at(-1) ?? element) as HTMLElement
  const copy = element.cloneNode(true) as HTMLElement
  copy.setAttribute(STATE, nextVariant(new Set(variants.map(stateName))))
  const position = getComputedStyle(last).position
  if (position === 'absolute' || position === 'fixed') {
    const top = Number.parseFloat(getComputedStyle(last).top) || 0
    copy.style.setProperty('top', `${Math.round(top + last.getBoundingClientRect().height + 20)}px`)
    copy.style.setProperty('left', getComputedStyle(last).left)
  }
  last.after(copy)
  select(board, copy)
  commit(board)
}

/** The selected component's set on the canvas, once it has variants: the box around them all. */
export const componentSet = computed<Rect | null>(() => {
  void revision.value
  const element = selectedElement.value
  const board = selectedBoard.value
  if (!element || !board || !componentName(element) || !hasVariants(element)) return null
  const spec = boardSpec(board)
  if (!spec) return null
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const variant of variantsOf(element)) {
    const box = variant.getBoundingClientRect()
    left = Math.min(left, box.left)
    top = Math.min(top, box.top)
    right = Math.max(right, box.right)
    bottom = Math.max(bottom, box.bottom)
  }
  return { x: spec.x + left, y: spec.y + top, w: right - left, h: bottom - top }
})
