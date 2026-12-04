import { focusStyles, panelFieldBase } from '@open-pencil/theme'

/**
 * Forevector: the comments sidebar as Paper draws it (spec `figma-comments-spec.md` §2.1), inside
 * Figma's structure. A 32px header reads "Comments" at 12/16 500 in gray-1, our zoom at its end.
 * Two control rows follow, 24 tall, 8 apart and 12 in: the Search field (the elevated control, a
 * 12px glyph in a 24px slot, a clear button once it holds text) and the sort button, then the
 * author and page selects and the Show resolved toggle, which turns blue when on.
 *
 * A row is padded 12 12 14 over a separator line, highlight-1 under the pointer and highlight-2
 * while its thread is open. Its first line is 20 tall: a 16px face, the name at 12/16 465 in
 * gray-2, the 6px blue-4 unread dot, then Resolve and More as 24px ghost buttons in gray-4, always
 * there. Under it, 22 in, the time at 12/16 465 in gray-4, then 12 lower the comment at 13/18 in
 * gray-1, three lines at most with its line breaks, and the replies line in gray-4. A resolved
 * thread's mark is filled blue-4. Empty, the list says so at 12/16 in gray-4, padded 12 inside 12.
 */
export default {
  slots: {
    panel: 'flex min-h-0 flex-1 flex-col',
    header:
      'flex h-8 shrink-0 items-center justify-between gap-2 ps-3 pe-2 text-xs leading-4 font-medium text-gray-1',
    title: 'min-w-0 truncate',
    controls: 'flex shrink-0 flex-col gap-2 pb-2',
    controlRow: 'flex h-6 items-center gap-2 px-3',
    search: 'relative flex h-6 min-w-0 flex-1 items-center',
    searchIcon:
      'pointer-events-none absolute inset-y-0 inset-s-0 flex w-6 items-center justify-center text-control-icon',
    searchGlyph: 'size-3',
    searchField: [
      panelFieldBase,
      'w-full ps-6 pe-6 leading-4 placeholder:text-gray-3 [&::-webkit-search-cancel-button]:appearance-none'
    ],
    searchClear: [
      'absolute inset-y-0 inset-e-0 flex w-6 cursor-pointer items-center justify-center rounded-md text-gray-3 hover:text-gray-1',
      focusStyles.ring
    ],
    searchClearGlyph: 'size-3',
    // The elevated control as a 24px square button; pressed, the control's pressed wash.
    controlButton:
      'size-6 shrink-0 rounded-md bg-control text-gray-2 shadow-(--fv-shadow-control) hover:bg-control hover:text-gray-1 active:bg-control-pressed aria-expanded:bg-control-pressed aria-pressed:bg-control-pressed',
    sortGlyph: 'h-3 w-3',
    resolvedGlyph: 'size-3.5',
    // On, the toggle's glyph is the filled blue mark a resolved row shows.
    resolvedOn:
      'text-[oklch(0.635_0.15_258)] [&_circle]:fill-[oklch(0.635_0.15_258)] [&_path]:stroke-white',
    select: 'min-w-0 flex-1 text-gray-3',
    selectValue: 'font-normal',
    selectChevron: 'h-3.5 w-5 text-gray-2',
    menuItem: 'relative ps-6',
    menuIndicator:
      'absolute inset-y-0 inset-s-2 inline-flex w-3 items-center justify-center [&_svg]:size-2.5',
    empty: 'mx-3 p-3 text-xs leading-4 text-gray-4',
    list: 'min-h-0 flex-1 overflow-y-auto pb-2',
    row: 'group/item relative flex flex-col border-b border-separator hover:bg-chrome-hl-1 data-[active]:bg-chrome-hl-2',
    // The whole row opens its thread; its buttons stand above it.
    rowButton: [
      'flex w-full cursor-pointer flex-col gap-3 pt-3 pe-3 pb-3.5 ps-3 text-start outline-none',
      focusStyles.ringInset
    ],
    head: 'flex min-w-0 flex-col',
    line: 'flex h-5 min-w-0 items-center gap-1.5 pe-14 group-data-[unread]/item:pe-[4.25rem]',
    face: 'relative flex size-4 shrink-0',
    avatar:
      'flex size-4 shrink-0 items-center justify-center overflow-hidden rounded-full text-[0.4375rem] leading-none font-semibold text-white',
    agentLogo: 'size-2.5',
    name: 'min-w-0 flex-1 truncate text-xs leading-4 font-caption text-gray-2',
    time: 'ps-[1.375rem] text-xs leading-4 font-caption text-gray-4',
    body: 'flex min-w-0 flex-col gap-1.5 ps-[1.375rem]',
    text: 'line-clamp-3 text-[0.8125rem] leading-[1.125rem] break-words whitespace-pre-line text-gray-1',
    replies: 'text-xs leading-4 font-caption text-gray-4',
    actions: 'absolute top-2.5 inset-e-3 z-10 flex items-center',
    unreadDot: 'me-1.5 size-1.5 shrink-0 rounded-full bg-[oklch(0.635_0.15_258)]',
    action: 'text-gray-4 hover:text-gray-1 aria-expanded:text-gray-1',
    actionGlyph: 'size-3.5',
    // Resolved, Paper's filled blue-4 mark with a white tick.
    resolvedMark:
      'text-[oklch(0.635_0.15_258)] [&_circle]:fill-[oklch(0.635_0.15_258)] [&_path]:stroke-white',
    // The thread menu, shared by a row and a card: Paper's plain rows, 12 in at both ends.
    threadItem: 'ps-3 pe-3'
  }
} as const
