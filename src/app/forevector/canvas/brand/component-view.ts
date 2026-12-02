/**
 * The component shown on the Components page and what its toolbar and panels act on: the story
 * picked, the variable modes it is drawn in, edits to the component, and handing a state to the
 * design agent or to the canvas.
 */
import { compact, uniq } from 'es-toolkit'
import { computed, nextTick } from 'vue'

import { leftView, showChat } from '../layout'
import { select, zoomToSelection } from '../state'
import { type BrandComponent } from './schema'
import { agentDraft, editBrand } from './store'
import { VIEWPORTS, type ComponentEntry, type Story } from './stories'
import { components, systemTokens } from './system'
import { collections } from './variables'
import { openStory, selectedStory, storyView } from './workspace'

export const currentComponent = computed<ComponentEntry | undefined>(
  () =>
    components.value.find((entry) => entry.name === selectedStory.value.component) ??
    components.value[0]
)
/** The story shown; undefined on the component's Docs page. */
export const currentStory = computed<Story | undefined>(() => {
  const state = selectedStory.value.state
  return state ? currentComponent.value?.stories.find((each) => each.state === state) : undefined
})

/** Collections with more than one mode, each a menu in the toolbar. */
export const modeCollections = computed(() =>
  systemTokens.value ? collections(systemTokens.value).filter((each) => each.modes.length > 1) : []
)
/** The mode picked in each of them, the first where none is. */
export const storyModes = computed<Record<string, string>>(() =>
  Object.fromEntries(
    modeCollections.value.map((each) => {
      const picked = storyView.value.modes[each.name]
      return [each.name, picked && each.modes.includes(picked) ? picked : each.modes[0]]
    })
  )
)
export function setStoryMode(collection: string, mode: string): void {
  storyView.value = { ...storyView.value, modes: { ...storyView.value.modes, [collection]: mode } }
}
export const storyViewport = computed(
  () => VIEWPORTS.find((each) => each.id === storyView.value.viewport) ?? VIEWPORTS[0]
)

export async function showOnCanvas(board: string, element: HTMLElement | null = null) {
  leftView.value = 'file'
  select(board, element)
  await nextTick()
  zoomToSelection()
}

/** Asks the design agent to draw a state not drawn yet, next to one that is. */
export function drawState(entry: ComponentEntry, state: string): void {
  const drawn = entry.stories.find((each) => each.board)
  const code = entry.code ? ` Match the code in ${entry.code}.` : ''
  const mark = `data-fv-component="${entry.name}" data-fv-state="${state}"`
  const text = drawn?.board
    ? `Add the ${entry.name} component in its ${state} state to ${drawn.board}, next to its ${drawn.state} state (the element marked data-fv-component="${entry.name}"), and mark the new element ${mark}.${code}`
    : `Draw the ${entry.name} component in its ${state} state on an artboard and mark its element ${mark}.${code}`
  agentDraft.value = { kind: 'design', text }
  showChat()
}

/** Edits the component in the project's kit; one inherited from a library is copied in first. */
export function editComponent(entry: ComponentEntry, change: (mine: BrandComponent) => void) {
  editBrand((kit) => {
    let mine = kit.components.find((each) => each.name === entry.name)
    if (!mine) {
      mine = {
        name: entry.name,
        description: entry.description,
        states: entry.stories.map((each) => each.state),
        code: entry.code,
        story: entry.story
      }
      kit.components.push(mine)
    }
    change(mine)
  })
}

export function renameComponent(entry: ComponentEntry, name: string): void {
  const next = name.trim()
  if (!next || next === entry.name) return
  editComponent(entry, (mine) => (mine.name = next))
  openStory(next, selectedStory.value.state)
}

/** Sets the states from a comma-separated list, as an array control reads one. */
export function setStates(entry: ComponentEntry, list: string): void {
  const states = uniq(compact(list.split(',').map((each) => each.trim())))
  if (states.length === 0) return
  editComponent(entry, (mine) => (mine.states = states))
}

export function removeComponent(name: string): void {
  editBrand((kit) => (kit.components = kit.components.filter((each) => each.name !== name)))
  if (selectedStory.value.component === name) openStory('')
}

export function newComponent(): void {
  let name = ''
  editBrand((kit) => {
    name = `Component ${kit.components.length + 1}`
    kit.components.push({ name, description: '', states: ['default'], code: '', story: '' })
  })
  if (name) openStory(name)
}
