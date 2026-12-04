/**
 * Forevector's editor chrome state: which view the left rail shows and the toolbelt's mode. Shared
 * by the rail, the toolbelt and the chat, so it lives here rather than in any one component.
 */
import { useLocalStorage } from '@vueuse/core'
import { computed, shallowRef, watch } from 'vue'

import { propertiesTab, type PropertiesTab } from '@/app/ai/chat/panel'

/**
 * What the left panel shows, picked on the nav rail as the canvas's rail picks it: the file's pages
 * and layers, the Brand (variables, styles, components), the Checks (design lint), or the agents.
 */
export type LeftPanelView = 'file' | 'brand' | 'checks' | 'agents'
export const leftPanelView = shallowRef<LeftPanelView>('file')

/** Brand's pages, fixed together at the top of its pane as on the canvas, then the memory. */
export const BRAND_PAGES = ['variables', 'styles', 'components', 'memory'] as const
export type BrandPage = (typeof BRAND_PAGES)[number]
export const brandPage = useLocalStorage<BrandPage>('forevector:design-brand-page', 'variables')
if (!(BRAND_PAGES as readonly string[]).includes(brandPage.value)) brandPage.value = 'variables'

/**
 * Whether a Brand page covers the canvas: Variables and Styles do, full size as Figma's variables
 * view; Components lists them in the pane, beside the canvas they are dragged onto, and Memory
 * keeps the canvas in view so its frames can be pinned.
 */
export const brandCoversCanvas = computed(
  () =>
    leftPanelView.value === 'brand' &&
    (brandPage.value === 'variables' || brandPage.value === 'styles')
)

/**
 * The File view's Pages list: how tall it may grow before it scrolls, and whether it is folded to
 * its header, as /canvas keeps its own (the list itself is the pane's shared PanePages).
 */
export const DESIGN_PAGES_HEIGHT = { initial: 160, min: 64 }
export const designPagesHeight = useLocalStorage(
  'forevector:design-pages-height',
  DESIGN_PAGES_HEIGHT.initial
)
export const designPagesCollapsed = useLocalStorage('forevector:design-pages-collapsed', false)

export function showBrandPage(page: BrandPage): void {
  brandPage.value = page
  leftPanelView.value = 'brand'
}

/**
 * The toolbelt's mode switch, as in Figma UI3. Design is the full tool set; Draw narrows it to
 * vector drawing; Motion adds the timeline under the canvas; Dev turns the right panel to code,
 * as Figma's Dev Mode does.
 */
export type EditorMode = 'draw' | 'design' | 'motion' | 'dev'
export const editorMode = shallowRef<EditorMode>('design')

/** Modes switched off for now, to keep the editor simple; the switch offers only the others. */
export const HIDDEN_EDITOR_MODES: ReadonlySet<EditorMode> = new Set(['draw', 'motion'])

export function showLeftPanel(view: LeftPanelView): void {
  leftPanelView.value = view
}

/** The right panel's main tab in a mode: Inspect (code) in Dev Mode, Design in the others. */
function mainTab(mode: EditorMode): PropertiesTab {
  return mode === 'dev' ? 'code' : 'design'
}

export function setEditorMode(mode: EditorMode): void {
  if (HIDDEN_EDITOR_MODES.has(mode)) mode = 'design'
  editorMode.value = mode
  propertiesTab.value = mainTab(mode)
}

/**
 * The right panel follows the mode switch, as in Figma, so it has no Design / Code / AI / Lint tabs
 * of its own. Whatever still asks for one of them (a menu command, a shortcut, the chat toggle, an
 * issue marker on the canvas) is turned into the matching mode or view: the chat opens in the
 * rail's Agents view, Lint in its Checks view, Code switches to Dev Mode, and Design or Animate
 * leaves it.
 */
watch(
  propertiesTab,
  (tab) => {
    if (tab === 'ai' || tab === 'lint') {
      showLeftPanel(tab === 'ai' ? 'agents' : 'checks')
      propertiesTab.value = mainTab(editorMode.value)
    } else if (tab === 'code' && editorMode.value !== 'dev') {
      editorMode.value = 'dev'
    } else if ((tab === 'design' || tab === 'animate') && editorMode.value === 'dev') {
      editorMode.value = 'design'
    }
  },
  { immediate: true, flush: 'sync' }
)
