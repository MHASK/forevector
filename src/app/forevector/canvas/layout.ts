/**
 * The artboard canvas's left side, laid out as Figma's: a rail that picks what the one left pane
 * shows (the file's pages and layers, or the agent chat), the pane as wide as a person last
 * dragged it for that view, and open or closed as they left it.
 */
import { useLocalStorage } from '@vueuse/core'
import { computed } from 'vue'

export interface ColumnWidth {
  initial: number
  min: number
  max: number
}

export type LeftView = 'file' | 'agents' | 'brand' | 'checks' | 'settings'

/**
 * The chat: 362px, a design tool's agent panel with its 330px prompt box (`research/figma-agent.md`);
 * narrower than 300px its rows no longer fit.
 */
export const CHAT_COLUMN: ColumnWidth = { initial: 362, min: 300, max: 720 }
/** Pages and layers: Figma's left panel, 241px at its narrowest. */
export const LAYERS_COLUMN: ColumnWidth = { initial: 241, min: 241, max: 480 }
/** Figma's nav rail, 57px with its border. */
export const RAIL_WIDTH = 57
/** What the canvas keeps however wide the pane gets, so it never vanishes. */
export const CANVAS_MIN_WIDTH = 360

export const leftView = useLocalStorage<LeftView>('forevector:canvas-left-view', 'file')
export const leftOpen = useLocalStorage('forevector:canvas-left-open', true)
// Its own key since the chat narrowed: the old one holds the wide chat's width.
export const chatWidth = useLocalStorage('forevector:canvas-agent-width', CHAT_COLUMN.initial)
export const layersWidth = useLocalStorage('forevector:canvas-layers-width', LAYERS_COLUMN.initial)
/** How tall the Pages list is above the layers: Figma's divider between them drags. */
export const PAGES_HEIGHT = { initial: 160, min: 64 }
export const pagesHeight = useLocalStorage('forevector:canvas-pages-height', PAGES_HEIGHT.initial)
/** The Pages list folded to its header, which then names the page shown, as Figma UI3's folds. */
export const pagesCollapsed = useLocalStorage('forevector:canvas-pages-collapsed', false)

export const chatOpen = computed(() => leftOpen.value && leftView.value === 'agents')

/** A rail item: shows its view, or folds the pane away when that view is already showing. */
export function pickLeftView(view: LeftView): void {
  if (leftOpen.value && leftView.value === view) {
    leftOpen.value = false
    return
  }
  leftView.value = view
  leftOpen.value = true
}

export function showChat(): void {
  leftView.value = 'agents'
  leftOpen.value = true
}

/** ⌘.: the chat, or back to the layers from it. */
export function toggleChat(): void {
  if (chatOpen.value) leftView.value = 'file'
  else showChat()
}
