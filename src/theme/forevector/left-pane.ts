import { focusStyles } from '@open-pencil/theme'

import type { LayerTreeTheme } from '@/theme/layer-tree'

/**
 * Forevector: the editor's left side in the measured compact panel's look (tokens in
 * forevector/controls.css, generated from tokens/tomadora-controls.tokens.json): the panel grey,
 * gray-1 text, gray-2 glyphs, separators, the ghost hover, and the elevated control for its fields.
 * Inside the editor's left pane the app's semantic slots (`text-sidebar-muted`, `bg-hover`, ...)
 * are re-pointed at those values (forevector/chrome.css); the pages and layers that /canvas's
 * always-dark pane shares take the `--fv-pane-*` variables in theme/aura.css, set to the same
 * measured values. Where Tomadora keeps a part the reference has no counterpart for (the rail and
 * its labels, the file's location row, the Layers header, a component's colour), it keeps its
 * place and takes these tokens.
 */

/** /canvas's own layer list: how far each level sits in from its parent. */
export const PANE_INDENT_REM = 1.0625
/** /canvas's own layer list: from a row's start to its chevron's gutter. */
export const PANE_ROW_START_REM = 0.625

/** The measured layer row: 28 tall, rows touching, full width. */
export const LAYER_ROW_REM = 1.75
/** A top-level row starts at the pane's edge; each level sits 16 further in. */
export const LAYER_ROW_START_REM = 0
export const LAYER_INDENT_REM = 1
/** The parts of a layer row, as measured. */
export const LAYER_PART_REM = {
  /** The gap before and after the buttons at the row's end. */
  gap: 0.25,
  /** The 20px disclosure cell holding the chevron, or the same width where none opens. */
  disclosure: 1.25,
  /** The 12px type glyph, straight after the disclosure cell. */
  icon: 0.75,
  /** From the glyph to the name: the name starts 40 in at the top level, 56 one level down. */
  iconGap: 0.5,
  /** An eye or lock: a 24px ghost button. */
  action: 1.5,
  /** The buttons sit side by side. */
  actionGap: 0,
  /** The row's last 8 after its buttons. */
  end: 0.5
} as const
/** From a row's indent to its name: the disclosure cell, the glyph and the gap after it. */
export const LAYER_NAME_START_REM =
  LAYER_ROW_START_REM + LAYER_PART_REM.disclosure + LAYER_PART_REM.icon + LAYER_PART_REM.iconGap
/** After the buttons at its end: the gap before them and the row's end padding. */
export const LAYER_ROW_END_REM = LAYER_PART_REM.gap + LAYER_PART_REM.end

/** /canvas's own layer list, which keeps Figma's rows. */
export const pane = {
  header: 'flex h-8 shrink-0 items-center',
  title: 'text-[0.6875rem] font-semibold text-(--fv-pane-text)',
  row: 'mx-1.5 flex h-6 w-[calc(100%-0.75rem)] items-center rounded-[0.375rem] text-start text-[0.75rem] outline-none focus-visible:ring-1 focus-visible:ring-(--fv-pane-focus)',
  layer: 'pe-2 text-(--fv-pane-text) hover:bg-(--fv-pane-hover)',
  layerSelected: 'bg-(--fv-pane-selected) text-(--fv-pane-text)',
  disclosure:
    'grid size-4 shrink-0 place-items-center rounded text-(--fv-pane-glyph) hover:bg-(--fv-pane-hover) hover:text-(--fv-pane-text)',
  glyph: 'grid size-4 shrink-0 place-items-center',
  glyphIcon: 'size-3 text-(--fv-pane-glyph)',
  nameGap: 'ms-1.5',
  detailGap: 'gap-1.5',
  name: 'text-(--fv-pane-text)',
  /** What follows a layer's name: a text layer's words in quotes, in `--ui-faint`. */
  detail: 'text-(--fv-pane-detail)'
} as const

/**
 * A field in the pane as the measured elevated control: the control wash under its shadow stack,
 * no border, radius 6, a 2px focus outline in the focus blue (`--fv-pane-control*`, aura.css).
 */
const field = [
  'border-0 bg-(--fv-pane-control) text-(--fv-pane-text) shadow-(--fv-pane-control-shadow) outline-hidden placeholder:text-(--fv-pane-glyph)',
  'focus:outline-2 focus:outline-solid focus:outline-(--fv-pane-ring)'
]

export const sidebar = {
  /** The pane and its end edge: the panel grey and a 1px separator. */
  root: 'border-e border-border bg-panel',

  /**
   * The rail: 28px tool tiles with radius 6 over 10px labels, gray-2 at rest; under the pointer
   * the ghost wash, the chosen one on the pressed tool grey (lifted with the toggle shadow in the
   * light theme, left-chrome.css) with its label in gray-1.
   */
  railItem:
    'group flex w-full cursor-pointer flex-col items-center gap-1 pb-2 text-3xs leading-3.5 font-normal text-sidebar-muted outline-none aria-pressed:text-sidebar-fg',
  railTile: [
    'flex size-7 items-center justify-center rounded-md text-sidebar-muted group-hover:bg-hover group-aria-pressed:bg-toolbar-pressed group-aria-pressed:text-sidebar-fg group-aria-pressed:shadow-(--fv-shadow-tool-pressed)',
    'group-focus-visible:outline-2 group-focus-visible:outline-offset-0 group-focus-visible:outline-solid group-focus-visible:outline-ring'
  ],
  railRule: 'mt-1 mb-2 h-px w-full shrink-0 bg-border',

  /** The pane's head: 40 tall over the separator, 12 in, 8 between. */
  header: 'flex h-10 shrink-0 items-center gap-2 px-3',
  /** The file's name: 13px at weight 500, a button with radius 7.5, padded 0 6. */
  headerName: [
    '-ms-1.5 flex h-7 min-w-0 cursor-default items-center gap-1 rounded-(--fv-radius-file-name) px-1.5 text-[0.8125rem] font-medium text-sidebar-fg hover:bg-hover',
    focusStyles.ring
  ],
  headerChevron: 'size-3 shrink-0 text-sidebar-muted',
  /** A view's name in that head (Brand, Checks), as the file's name. */
  paneTitle: 'min-w-0 flex-1 truncate text-[0.8125rem] font-medium text-sidebar-fg',
  /** The file's location and save state under its name: 12px in gray-2. */
  headerDetail: 'flex h-5 min-w-0 items-center gap-2 px-3 text-xs text-sidebar-muted',
  /** The elevated field, naming the file in place. */
  headerInput: [
    'h-6 min-w-0 flex-1 rounded-md border-0 bg-control px-1.5 text-[0.8125rem] font-medium text-gray-1 shadow-(--fv-shadow-control) outline-hidden',
    'focus:outline-2 focus:outline-solid focus:outline-ring'
  ],

  /**
   * A group's head (Pages, Layers): a 24px row, its title 12px at weight 500 in gray-1 starting
   * 20 in, the disclosure chevron in gray-2 in the 20px before it, its 24px buttons at the end.
   */
  groupHeader: 'group/caption mt-1 flex h-6 shrink-0 items-center gap-0 pe-2 text-(--fv-pane-text)',
  groupHeaderHover: '',
  groupTitle: [
    'relative flex h-6 min-w-0 flex-1 items-center gap-1 ps-5 text-start text-xs leading-4 font-medium outline-none',
    'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring'
  ],
  groupChevron:
    'absolute inset-s-1 top-1/2 size-3 shrink-0 -translate-y-1/2 text-(--fv-pane-glyph)',
  groupChevronOpen: '',
  groupChevronFolded: '-rotate-90 rtl:rotate-90',
  groupAction: 'size-6 rounded-md',
  groupActionIcon: 'size-3.5',

  /** Page rows: 24 tall, touching, full width; the glyph 20 in and the name 40 in, as layers. */
  list: 'flex flex-col',
  item: [
    'relative flex h-6 w-full items-center gap-2 ps-5 pe-4 text-start text-xs',
    focusStyles.ringInset
  ],
  itemIdle: 'text-(--fv-pane-text) hover:bg-(--fv-pane-hover)',
  /** The current page reads by the check at its end, without a fill of its own. */
  itemShown: 'text-(--fv-pane-text) hover:bg-(--fv-pane-hover)',
  /** The page glyph, 12px at 0.6 opacity as a layer's. */
  itemIcon: 'size-3 shrink-0 opacity-60',
  /** The current page's check, 12px at the row's end. */
  itemCheck: 'ms-auto size-3 shrink-0 text-(--fv-pane-text)',
  /** A page named in place: the elevated field in the row. */
  itemInput: ['mx-3 my-0 block h-6 w-[calc(100%-1.5rem)] rounded-md px-1.5 text-xs', ...field],
  search: 'shrink-0 px-3 py-1',
  searchField: ['h-6 w-full rounded-md px-1.5 text-xs leading-4', ...field],
  empty: 'ps-5 pe-3 pt-1 pb-3 text-xs text-(--fv-pane-glyph)',
  divider: 'h-px flex-1 bg-(--fv-pane-line)',
  dropLine: 'pointer-events-none absolute inset-x-3 z-10 h-0.5 rounded-full bg-(--fv-pane-focus)',
  /**
   * The separator under the pages, which drags: a 4px band over it in the separator colour under
   * the pointer, the focus blue while focused.
   */
  resizeRule:
    'relative mt-1 h-px shrink-0 bg-(--fv-pane-line) outline-hidden after:absolute after:inset-x-0 after:-top-0.5 after:h-1 after:cursor-row-resize hover:after:bg-(--fv-pane-line) focus-visible:after:bg-(--fv-pane-focus)',

  /**
   * A view's own rows (Brand's pages), as the measured token list's rows: 28 tall, full width, a
   * 14px glyph at 0.6 opacity, 12px names in gray-1, the shown one on the selected row grey.
   */
  nav: 'flex shrink-0 flex-col border-b border-border py-1',
  navItem: [
    'flex h-7 w-full items-center gap-2 px-3 text-start text-xs text-sidebar-fg hover:bg-hover aria-[current=page]:bg-panel-selected-muted',
    focusStyles.ringInset
  ],
  navIcon: 'size-3.5 shrink-0 opacity-60',

  /** The components list (assets): its page captions as group heads, its items as rows. */
  assetGroupTitle: 'mt-1 px-3 py-1 text-xs leading-4 font-medium text-sidebar-fg',
  assetItem: 'group/asset rounded-md text-start text-sidebar-fg hover:bg-hover',
  /** A grid tile, titled in 12px. */
  assetTile: 'flex min-w-0 flex-col items-center gap-1 p-1.5 text-xs',
  /** A list row: 28 tall, 12px. */
  assetRow: 'flex h-7 w-full items-center gap-2 px-3 text-xs',

  /** The foot: 40 tall over the separator, 12px in gray-2. */
  footer:
    'mt-auto flex min-h-10 shrink-0 items-center gap-2 border-t border-border px-3 py-2 text-xs text-sidebar-muted select-none',
  /** Its words padded as the reference's link buttons (4 6), so they line up with them. */
  footerText: 'min-w-0 truncate px-1.5 py-1'
} as const

/**
 * The Design editor's layer tree, given to it as its `ui`: the measured layer rows. A row is 28
 * tall and full width with no radius; 12px names in gray-1; a 20px disclosure cell with the chevron
 * in gray-2, then the 12px type glyph at 0.6 opacity and 8 before the name. Under the pointer it
 * takes a faint lift, and selected it sits on the selected row grey (no accent fill); both are
 * solids (`--fv-pane-hover`/`-selected`) so the eye and lock, 24px ghost buttons shown on hover,
 * can cover a long name. A component's glyph and name keep the app's component colour (the
 * selected glyph's ink is in left-chrome.css). A layer dragged into a frame lights that frame with a
 * focus-blue edge, and the line between rows is the focus blue.
 */
export const paneLayerTreeUI = {
  viewport: 'text-xs',
  row: 'rounded-none pe-0 text-xs text-(--fv-pane-text) not-data-selected:hover:[--layer-row-bg:var(--fv-pane-hover)] data-selected:text-(--fv-pane-text) data-selected:[--layer-row-bg:var(--fv-pane-selected)] data-[drop-position=child]:text-(--fv-pane-text) data-[drop-position=child]:outline-1 data-[drop-position=child]:-outline-offset-1 data-[drop-position=child]:outline-solid data-[drop-position=child]:outline-(--fv-pane-ring) data-[drop-position=child]:[--layer-row-bg:var(--fv-pane-hover)]',
  content: 'ms-0 gap-0',
  disclosure: 'text-(--fv-pane-glyph) transition-none',
  icon: 'me-2 opacity-60 in-data-component:opacity-100',
  label: 'in-data-component:text-component',
  trailing: 'pe-2',
  actions: '',
  action: 'rounded-md text-(--fv-pane-glyph) hover:bg-(--fv-pane-lift) hover:text-(--fv-pane-text)',
  actionIcon: 'size-3',
  dropIndicator: 'bg-(--fv-pane-focus) data-[drop-position=child]:hidden',
  renameRow: 'rounded-none pe-0 text-xs text-(--fv-pane-text)',
  renameIcon: 'me-2 opacity-60',
  renameInput:
    'h-5.5 rounded-md border-0 bg-(--fv-pane-control) px-1.5 text-xs leading-5 text-(--fv-pane-text) shadow-(--fv-pane-control-shadow) outline-hidden focus:outline-2 focus:outline-solid focus:outline-(--fv-pane-ring)'
} satisfies Partial<Record<keyof LayerTreeTheme['slots'], string>>
