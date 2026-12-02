/**
 * The design system pages' shared look, matched to Figma UI3's dark panels: 11px labels, 24px
 * fields on #383838, the blue focus ring, rows split by hairlines rather than boxed in cards.
 */
export const LABEL = 'text-[0.6875rem] leading-4 text-white/50'
export const HEADING = 'text-[0.75rem] leading-4 font-semibold text-white/90'
export const FIELD =
  'h-6 min-w-0 rounded-[0.3125rem] bg-[#383838] px-2 text-[0.6875rem] text-white/90 outline-none placeholder:text-white/35 hover:bg-[#3e3e3e] focus:outline focus:outline-1 focus:outline-[#0c8ce9]'
export const AREA =
  'min-h-14 w-full resize-y rounded-[0.3125rem] bg-[#383838] px-2 py-1.5 text-[0.6875rem] leading-4 text-white/90 outline-none placeholder:text-white/35 hover:bg-[#3e3e3e] focus:outline focus:outline-1 focus:outline-[#0c8ce9]'
/** A field inside a table row: plain text until hovered or focused, as Figma's style lists. */
export const CELL =
  'h-6 min-w-0 rounded-[0.3125rem] bg-transparent px-2 text-[0.6875rem] text-white/90 outline-none placeholder:text-white/25 hover:bg-[#383838] focus:bg-[#383838] focus:outline focus:outline-1 focus:outline-[#0c8ce9]'
/** A page that reads as a document: one column, sections one after another. */
export const PAGE = 'mx-auto flex w-full max-w-[47.5rem] flex-col gap-8 px-8 pt-6 pb-16'
/** A label beside its field, as Figma's property rows. */
export const ROW = 'grid grid-cols-[8.5rem_minmax(0,1fr)] items-start gap-x-3 gap-y-1'
export const BUTTON =
  'flex h-6 items-center gap-1.5 rounded-[0.3125rem] px-2 text-[0.6875rem] text-white/80 hover:bg-white/[0.08] hover:text-white'
export const PRIMARY =
  'flex h-6 items-center gap-1.5 rounded-[0.3125rem] bg-[#0c8ce9] px-2.5 text-[0.6875rem] font-medium text-white hover:bg-[#0a7fd4]'
export const TABLE_ROW = 'grid min-h-9 items-center gap-2 border-b border-white/[0.06] px-1'

/** The value an input holds when an edit is committed. */
export function inputValue(event: Event): string {
  return event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement
    ? event.target.value
    : ''
}

/** Figma's sidebar rows: a 24 px pill in a 32 px row, 11 px text; the selected one #383838, bold. */
export const NAV_ROW =
  'mx-1.5 my-0.5 flex h-6 w-[calc(100%-0.75rem)] cursor-default items-center gap-2 rounded-[0.3125rem] px-2.5 text-start text-[0.6875rem] outline-none focus-visible:ring-1 focus-visible:ring-[#0c8ce9]'
export function navTint(on: boolean): string {
  return on ? 'bg-[#383838] font-semibold text-white' : 'text-white/90 hover:bg-[#383838]/60'
}
