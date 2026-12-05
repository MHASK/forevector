/**
 * Where the design system workspace is: the page shown, and on the Variables page the collection
 * and group picked in the list beside it, as Figma's variables view keeps them.
 */
import { useLocalStorage } from '@vueuse/core'
import { shallowRef } from 'vue'

import { startBrand } from './store'
import { type ViewportID } from './stories'
import { startTokens } from './token/store'

export const SYSTEM_PAGES = ['variables', 'styles', 'components'] as const
export type SystemPage = (typeof SYSTEM_PAGES)[number]

export const systemPage = useLocalStorage<SystemPage>('forevector:system-page', 'variables')
// A page this view no longer has (checks and code moved to their own views) opens Variables.
if (!(SYSTEM_PAGES as readonly string[]).includes(systemPage.value)) systemPage.value = 'variables'
export const systemCollection = useLocalStorage('forevector:system-collection', '')
/** The group filtering the variables table; empty shows all of the collection's variables. */
export const systemGroup = shallowRef('')

/**
 * What the Components page shows, as a story path: a component and one of its states (a story),
 * or its Docs page where the state is empty.
 */
export const selectedStory = useLocalStorage('forevector:system-story', {
  component: '',
  state: ''
})

export function openStory(component: string, state = ''): void {
  systemPage.value = 'components'
  selectedStory.value = { component, state }
}

export type StoryBackground = '' | 'light' | 'dark'

/** What `storyView` keeps: the toolbar's settings, held from story to story. */
interface StoryView {
  viewport: ViewportID
  outline: boolean
  grid: boolean
  background: StoryBackground
  modes: Record<string, string>
}

/**
 * The toolbar's settings for a story: its width, variable modes, background, grid and outlines.
 * They hold from story to story, as the toolbar's globals do.
 */
export const storyView = useLocalStorage<StoryView>(
  'forevector:system-story-view',
  { viewport: 'board', outline: false, grid: false, background: '', modes: {} },
  { mergeDefaults: true }
)
// A background an earlier version stored (it had a "canvas" one) shows the preview's own.
if (!['', 'light', 'dark'].includes(storyView.value.background)) {
  storyView.value = { ...storyView.value, background: '' }
}
/** The story's zoom; 1 is its own size. */
export const storyZoom = shallowRef(1)

export const ADDON_TABS = ['controls', 'variables', 'checks', 'code'] as const
export type AddonTab = (typeof ADDON_TABS)[number]
/** The addons panel under a story: shown or not, its height and its open tab. */
export const addonsPanel = useLocalStorage(
  'forevector:system-addons',
  { open: true, height: 300, tab: 'controls' as AddonTab },
  { mergeDefaults: true }
)

export function openVariables(collection: string, group = ''): void {
  systemPage.value = 'variables'
  systemCollection.value = collection
  systemGroup.value = group
}

/** A kit and variables to start from: seeded from the artboards, or empty. */
export function startSystem(fromCanvas: boolean): void {
  startBrand(fromCanvas)
  startTokens(fromCanvas)
}
