/**
 * The list is its own `tokens-list` container, so its columns follow the space left beside the
 * inspector. Below 42rem (`@2xl`) the CSS name moves under the token name; the value columns
 * repeat `--token-modes` times. The name keeps a width of its own, so a collection with more
 * modes than fit scrolls sideways instead of hiding its names.
 */
const COLUMNS =
  'grid-cols-[minmax(8rem,1.4fr)_repeat(var(--token-modes),minmax(6rem,1fr))] @2xl/tokens-list:grid-cols-[minmax(8rem,1.1fr)_minmax(8rem,1fr)_repeat(var(--token-modes),minmax(7rem,1fr))]'

// Forevector: the token list as the measured theme tab's list: 28px rows of 12px gray-1 names
// with a 14px swatch, values in gray-3 with tabular figures, group captions at 12px weight 500, the
// ghost wash under the pointer and the selected row grey (no accent ring) for the chosen rows. Its
// drop line between rows is the focus blue.
export default {
  slots: {
    root: '@container/tokens-list flex min-w-0 flex-1 flex-col overflow-auto',
    header: [
      'sticky top-0 z-10 grid min-h-7 min-w-min items-center gap-3 border-b border-separator bg-panel px-3 py-1 text-xs font-medium text-gray-2',
      COLUMNS
    ],
    group: 'flex h-7 items-center px-3 pt-1 text-xs font-medium text-gray-1',
    row: [
      COLUMNS,
      'grid min-h-7 min-w-min cursor-pointer items-center gap-3 px-3 py-1 text-xs text-gray-1 outline-none transition-colors duration-100 hover:bg-ghost-hover data-[highlighted]:bg-ghost-hover data-[state=checked]:bg-chrome-hl-1 data-[dragging]:opacity-50 data-[drop=after]:shadow-[inset_0_-2px_0_var(--color-focus)] data-[drop=before]:shadow-[inset_0_2px_0_var(--color-focus)] motion-reduce:transition-none'
    ],
    name: 'flex min-w-0 flex-col truncate',
    nameLine: 'flex min-w-0 items-center gap-1.5',
    /** A token's type, or that a formula gives its value. */
    icon: 'size-3 shrink-0 text-gray-2',
    /** The CSS name as its own column, from 42rem of list width. */
    // CSS names read left to right, `--color-primary`, aligned with the column in either direction.
    cssColumn:
      'hidden truncate font-mono text-2xs text-gray-3 rtl:[direction:ltr] rtl:text-end @2xl/tokens-list:block',
    /** The CSS name column's title, in the header's own font like the others. */
    headerCssColumn: 'hidden @2xl/tokens-list:block',
    /** The CSS name under the token name, below 42rem of list width. */
    cssStacked:
      'truncate font-mono text-2xs text-gray-3 rtl:[direction:ltr] rtl:text-end @2xl/tokens-list:hidden',
    value:
      'flex min-w-0 animate-in items-center gap-2 truncate text-xs text-gray-3 tabular-nums fade-in duration-150 motion-reduce:animate-none',
    /** An alias: its target's name, as wide as the name, and what it gives. */
    aliasPill: 'max-w-[65%] flex-none',
    aliasResult: 'truncate text-gray-3',
    /** Marks a value whose CSS is an expression, which its tooltip shows. */
    expressionBadge:
      'shrink-0 rounded-sm border border-gray-5 px-1 font-sans text-4xs leading-3.5 font-medium text-gray-2',
    modeHeader: 'flex min-w-0 flex-col gap-0.5',
    /** When a mode applies: words in the UI font, a selector or query in the code font. */
    modeCondition:
      'truncate text-2xs font-normal text-gray-3 data-[code]:font-mono data-[code]:text-3xs',
    empty: 'px-3 py-8 text-center text-xs text-gray-2'
  }
} as const
