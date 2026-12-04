import { focusStyles } from '@open-pencil/theme'

import { sidebar } from '@/theme/forevector/left-pane'

/**
 * Forevector: Brand's Memory page in the Design editor's left pane, in the pane's own look
 * (`./left-pane.ts`): group heads as Pages and Layers have, 12px rows in gray-1 with their details
 * in gray-2 under them, buttons that show on hover, and the elevated field for writing in place.
 * Nothing is drawn as a chip or badge: a rule is its words.
 */

/** The pane's elevated field, as `left-pane.ts` draws its own. */
const field = [
  'border-0 bg-(--fv-pane-control) text-(--fv-pane-text) shadow-(--fv-pane-control-shadow) outline-hidden placeholder:text-(--fv-pane-glyph)',
  'focus:outline-2 focus:outline-solid focus:outline-(--fv-pane-ring)'
]

/** Buttons over a row's end, shown on hover or focus. */
const overRow = [
  'pointer-events-none absolute inset-e-2 flex items-center rounded-md bg-(--fv-pane-hover) opacity-0',
  'group-hover/memory:pointer-events-auto group-hover/memory:opacity-100 group-focus-within/memory:pointer-events-auto group-focus-within/memory:opacity-100'
]

export const memory = {
  /** Under Brand's pages: the page itself, which scrolls. */
  body: 'flex min-h-0 flex-1 flex-col overflow-y-auto pb-3',
  intro: 'px-3 pt-2 pb-1 text-2xs leading-4 text-(--fv-pane-glyph)',
  notice: 'px-3 pt-1 text-2xs leading-4 text-(--fv-pane-glyph)',

  /** A group (Suggestions, Rules, Style references): its head as Pages heads its list. */
  section: 'flex flex-col pt-1',
  head: 'mt-1 flex h-6 shrink-0 items-center gap-0 ps-3 pe-2 text-(--fv-pane-text)',
  title: 'min-w-0 flex-1 truncate text-xs leading-4 font-medium',
  headAction: sidebar.groupAction,
  headActionIcon: sidebar.groupActionIcon,
  empty: 'px-3 pt-1 pb-2 text-xs leading-4 text-(--fv-pane-glyph)',

  /** A rule or a suggestion: its words, wrapped, with who and when under them. */
  row: 'group/memory relative flex w-full items-start gap-1 py-1.5 ps-3 pe-2 text-xs text-(--fv-pane-text) hover:bg-(--fv-pane-hover)',
  rowBody: 'min-w-0 flex-1',
  rowText: 'block leading-4 break-words whitespace-pre-wrap',
  rowMeta: 'mt-0.5 block text-2xs leading-4 break-words text-(--fv-pane-glyph)',
  rowReason: 'mt-0.5 block text-2xs leading-4 break-words text-(--fv-pane-glyph)',
  /**
   * The row's buttons, over its end on hover or while one is focused, on the row's own hover
   * grey, so its words take the full width the rest of the time.
   */
  rowActions: ['top-1', ...overRow],
  rowAction:
    'size-6 rounded-md text-(--fv-pane-glyph) hover:bg-(--fv-pane-lift) hover:text-(--fv-pane-text)',
  rowActionIcon: 'size-3',
  decide: 'mt-1.5 flex gap-1',

  /** A pinned frame: its thumbnail, its name, and where it is. */
  reference: [
    'group/memory relative flex w-full items-center gap-2 py-1 ps-3 pe-2 text-start text-xs text-(--fv-pane-text) hover:bg-(--fv-pane-hover)',
    focusStyles.ringInset
  ],
  referenceOpen: 'flex min-w-0 flex-1 items-center gap-2 text-start outline-none',
  thumbnail:
    'flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-(--fv-pane-control)',
  thumbnailImage: 'max-h-full max-w-full',
  thumbnailIcon: 'size-3.5 text-(--fv-pane-glyph)',
  referenceName: 'block truncate leading-4',
  referenceMeta: 'mt-0.5 block truncate text-2xs leading-4 text-(--fv-pane-glyph)',
  /** A reference's buttons, centred on its thumbnail. */
  referenceActions: ['top-1/2 -translate-y-1/2', ...overRow],

  /** Writing a rule or a note in place. */
  fieldWrap: 'flex flex-col gap-1 py-1 ps-3 pe-2',
  field: ['block w-full resize-none rounded-md px-1.5 py-1 text-xs leading-4', ...field],
  fieldHint: 'text-2xs leading-4 text-(--fv-pane-glyph)'
} as const
