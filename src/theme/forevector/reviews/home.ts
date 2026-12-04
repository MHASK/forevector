/**
 * Forevector: Home › Reviews (user, 2026-12-04: "Reviews"; design `ReviewsHome.dc.html`), on Home's
 * list (`../work/list.ts`), whose toolbar, rows, columns, faces and times it shares: the 40px group
 * headings over hairlines, the 44 x 28 picture of the frames a review covers, one white sheet per
 * frame, and the 160px file and requester columns.
 */
export default {
  slots: {
    // The project filter: its folder and chevron alone, as the design draws it.
    filter: 'h-7 shrink-0 gap-1.5 px-2 text-muted',
    filterIcon: 'size-4 shrink-0',
    filterChevron: 'size-3 shrink-0',
    // A group's heading: 40 tall, 16 in, 12px semibold muted over its hairline.
    heading:
      'm-0 box-border flex h-10 items-center border-b border-border ps-4 text-xs font-semibold text-muted',
    group: 'm-0 list-none p-0',
    // The picture: 44 x 28 on a tenth of the ink, 4 round, the sheets 3 apart in its middle.
    thumb:
      'flex h-7 w-11 shrink-0 items-center justify-center gap-[0.1875rem] rounded-sm bg-border',
    // A frame's sheet, 8 x 17, white whatever the theme, as a screen is; its title line, a field
    // and its button in the design's fixed greys and ink.
    sheet:
      'relative h-[1.0625rem] w-2 rounded-[0.0625rem] bg-white shadow-[0_0_0_0.5px_var(--color-input-border)]',
    sheetTitle: 'absolute inset-s-px top-0.5 h-px w-1 bg-[#9a9a9a]',
    sheetField: 'absolute inset-x-px top-[0.3125rem] h-0.5 rounded-[0.03125rem] bg-[#e6e6e6]',
    sheetButton:
      'absolute inset-x-px bottom-[0.09375rem] h-[0.09375rem] rounded-[0.0625rem] bg-[#1a1a1a]',
    // The file and requester columns, 160 each, 6 between glyph and word.
    column: 'flex w-40 shrink-0 items-center gap-1.5 text-xs whitespace-nowrap',
    columnText: 'min-w-0 truncate',
    fileIcon: 'size-3.5 shrink-0',
    // The time, at the end as on Home's lists, wide enough for "Just now" on one line.
    time: 'min-w-10 shrink-0 text-end text-xs whitespace-nowrap',
    // An agent's logo in its person's face, 9px.
    logo: 'size-[0.5625rem]'
  }
}
