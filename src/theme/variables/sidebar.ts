// Forevector: the collections beside the token list in the measured pane rows: 28 tall, 12px gray-1,
// captions 12px weight 500 in gray-2, the ghost wash under the pointer, the shown one on the
// selected row grey.
export default {
  slots: {
    root: 'flex w-52 shrink-0 flex-col gap-4 overflow-y-auto border-e border-border p-2',
    section: 'flex flex-col gap-0.5',
    heading: 'mb-1 flex items-center justify-between px-2',
    title: 'text-xs font-medium text-gray-2',
    item: 'flex h-7 shrink-0 cursor-pointer items-center gap-2 rounded-md pe-2 ps-[calc(0.5rem+var(--depth,0)*1rem)] text-start text-xs text-gray-1 hover:bg-ghost-hover data-[active]:bg-chrome-hl-1 data-[active]:font-medium',
    groupLabel: 'truncate',
    count: 'ms-auto text-xs text-gray-3 tabular-nums'
  }
} as const
