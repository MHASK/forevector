import { floatingSurface } from '@/theme/overlay'

/**
 * Forevector: the keyboard shortcuts sheet, as the reference's Hotkeys sheet: a floating panel at
 * the editor's top left, 280 wide and as tall as the window allows, its title and close over a
 * search field, then each group named in gray-3 over 28px rows, the key on the right in a key cap.
 */
export default {
  slots: {
    root: [
      'fixed inset-s-2 top-12 bottom-2 z-40 flex max-h-[35rem] w-70 flex-col overflow-hidden',
      floatingSurface
    ],
    header: 'flex h-10 shrink-0 items-center justify-between ps-3 pe-2',
    title: 'text-[0.8125rem] font-medium text-gray-1',
    search: 'shrink-0 px-2 pb-2',
    // No clear button of the browser's, as the reference's field has none.
    searchInput: '[&::-webkit-search-cancel-button]:appearance-none',
    searchIcon: 'size-3.5 text-gray-2',
    list: 'scrollbar-thin min-h-0 flex-1 overflow-y-auto px-1 pb-2',
    group: 'flex flex-col pt-2',
    groupLabel: 'flex h-7 items-center px-2 text-[0.8125rem] text-gray-3 select-none',
    row: 'flex h-7 items-center justify-between gap-3 rounded-md px-2 text-[0.8125rem] text-gray-1',
    label: 'min-w-0 truncate',
    // The key cap as Settings' search draws it, in the interface's font as the reference's, the
    // glyphs left to right in either direction.
    key: 'flex h-5.5 min-w-5.5 shrink-0 items-center justify-center rounded-md border border-kbd-border bg-kbd px-1.5 font-sans text-xs leading-none text-on-kbd [direction:ltr] [unicode-bidi:isolate]',
    empty: 'px-2 py-3 text-[0.8125rem] text-gray-3'
  }
} as const
