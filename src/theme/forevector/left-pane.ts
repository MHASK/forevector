import type { LayerTreeTheme } from '@/theme/layer-tree'

/**
 * Forevector: the left pane's Pages and Layers, one source for /canvas and the Design editor so
 * the two read alike. A section header is a 32px row with an 11px semibold title 16 in. A row is a
 * 24px pill 6 in from the pane's edges, rows 4 apart, its text 12px: the page or layer shown on a
 * lighter fill, a shade of it under the pointer. A layer row puts its chevron in a 16px gutter
 * before the glyph, so a layer's glyph lines up with its siblings' whether or not it opens, as in
 * Figma UI3; a level indents 17. Colors are the `--fv-pane-*` variables in theme/figma-ui3.css.
 */

/** A row with the space under it: a 24px pill and 4 before the next. */
export const PANE_ROW_PITCH_REM = 1.75
/** How far each level of layers sits in from its parent. */
export const PANE_INDENT_REM = 1.0625
/** From a row's start to its chevron's gutter. */
export const PANE_ROW_START_REM = 0.625
/**
 * In the Design editor's layer tree, from a row's indent to its name: the pill's 2 of padding, its
 * start, the chevron's gutter, the glyph's 16px box and the 6 before the name.
 */
export const PANE_LAYER_NAME_START_REM = 0.125 + PANE_ROW_START_REM + 1 + 1 + 0.375
/** And after the buttons at its end: their 8, the 4 before them and the pill's 2. */
export const PANE_LAYER_ROW_END_REM = 0.5 + 0.25 + 0.125

export const pane = {
  /** A section's header row: Pages, Layers. */
  header: 'flex h-8 shrink-0 items-center',
  title: 'text-[0.6875rem] font-semibold text-(--fv-pane-text)',
  /** The line under the pages, which drags to make the list taller. */
  line: 'bg-(--fv-pane-line)',
  /** A list of rows, 4 apart. */
  list: 'flex flex-col gap-1',
  row: 'mx-1.5 flex h-6 w-[calc(100%-0.75rem)] items-center rounded-[0.375rem] text-start text-[0.75rem] outline-none focus-visible:ring-1 focus-visible:ring-(--fv-pane-focus)',
  /** A page row: the page shown on the lighter fill. */
  page: 'px-2.5 text-(--fv-pane-text-idle) hover:bg-(--fv-pane-hover)',
  pageShown: 'bg-(--fv-pane-selected) px-2.5 text-(--fv-pane-strong)',
  /** A layer row, selected or not. */
  layer: 'pe-2 text-(--fv-pane-text) hover:bg-(--fv-pane-hover)',
  layerSelected: 'bg-(--fv-pane-selected) text-(--fv-pane-text)',
  /** The 16px gutter that holds a layer's chevron, or stays empty. */
  disclosure:
    'grid size-4 shrink-0 place-items-center rounded-[0.25rem] text-(--fv-pane-glyph) hover:bg-(--fv-pane-hover) hover:text-(--fv-pane-text)',
  /** A layer's glyph, 12px in a 16px box. */
  glyph: 'grid size-4 shrink-0 place-items-center',
  glyphIcon: 'size-3 text-(--fv-pane-glyph)',
  /** From the glyph to the name, and from the name to its detail. */
  nameGap: 'ms-1.5',
  detailGap: 'gap-1.5',
  name: 'text-(--fv-pane-text)',
  /** What follows a layer's name in grey: a text layer's words in quotes. */
  detail: 'text-(--fv-pane-detail)',
  /** A field typed into a row: a new name, the pages' search. */
  input:
    'rounded-[0.375rem] border border-(--fv-pane-focus) bg-(--fv-pane-field) text-[0.75rem] font-medium text-(--fv-pane-strong) outline-none',
  search:
    'h-7 w-full rounded-[0.3125rem] bg-(--fv-pane-field) px-2 text-[0.6875rem] text-(--fv-pane-strong) outline-none placeholder:text-(--fv-pane-detail) focus:outline-1 focus:outline-(--fv-pane-focus)',
  dropLine: 'pointer-events-none absolute inset-x-1.5 z-10 h-0.5 rounded-full bg-(--fv-pane-focus)'
} as const

/**
 * The same rows for the Design editor's layer tree, given to it as its `ui`. Its virtualized rows
 * are a whole pitch tall, so the pill is the row's content box: 2 of padding on every side (the
 * list adds 4 at the sides) and the fill clipped to it, with an 8px radius that leaves 6 at the
 * pill's corners.
 */
export const paneLayerTreeUI = {
  row: 'rounded-[0.5rem] bg-clip-content p-0.5 text-[0.75rem] text-(--fv-pane-text) not-data-selected:hover:[--layer-row-bg:var(--fv-pane-hover)] data-selected:[--layer-row-bg:var(--fv-pane-selected)]',
  content: 'ms-2.5 gap-0',
  disclosure: 'text-(--fv-pane-glyph) hover:text-(--fv-pane-text)',
  // A component's glyph and name stay purple, as Figma and /canvas draw them.
  icon: 'mx-0.5 text-(--fv-pane-glyph) opacity-100 in-data-component:text-component',
  label: 'ms-1.5 gap-1.5 in-data-component:text-component',
  trailing: 'pe-2',
  renameRow: 'p-0.5 text-[0.75rem]',
  renameIcon: 'mx-0.5 text-(--fv-pane-glyph) opacity-100',
  renameInput: 'ms-1.5 h-6 px-1.5 text-[0.75rem]'
} satisfies Partial<Record<keyof LayerTreeTheme['slots'], string>>
