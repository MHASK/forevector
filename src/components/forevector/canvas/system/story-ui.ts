/**
 * The Components page's look, Storybook's dark theme as measured (research/storybook-ui.md):
 * #1B1C1D behind, #222325 bars with a hairline under them, #C9CCCF text, #95999D muted, #479DFF
 * for what is on.
 */

/** A 28px toolbar icon button, 4px rounded. */
export const SB_TOOL = 'grid size-7 shrink-0 place-items-center rounded-[0.25rem] outline-none'
export function sbTint(on: boolean): string {
  return on
    ? 'bg-[rgba(71,157,255,0.07)] text-[#479DFF]'
    : 'text-[#95999D] hover:bg-[rgba(71,157,255,0.07)] hover:text-[#479DFF]'
}
/** A 40px bar: the toolbar, the addons' tab bar, a docs block's bar. */
export const SB_BAR =
  'flex h-10 shrink-0 items-center bg-[#222325] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)]'
/** The 1px rule between toolbar groups. */
export const SB_SEPARATOR = 'mx-0.5 h-5 w-px shrink-0 bg-white/10'
/** A text field in a control: 32px, #1B1C1D, a hairline inside. */
export const SB_INPUT =
  'h-8 w-full min-w-0 rounded-[0.25rem] bg-[#1B1C1D] px-2.5 text-[0.8125rem] text-[#C9CCCF] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)] outline-none placeholder:text-[#95999D] focus:shadow-[inset_0_0_0_1px_#479DFF]'
/** A plain text button under a story block ("Show code"). */
export const SB_TEXT_BUTTON =
  'flex h-7 items-center gap-1.5 rounded-[0.25rem] px-2.5 text-[0.75rem] font-bold text-[#95999D] hover:text-[#479DFF]'
/** Storybook's backgrounds: none leaves the preview white. */
export const SB_BACKGROUNDS = { none: '#FFFFFF', light: '#F8F8F8', dark: '#333333' } as const
/** Storybook's grid: 20px cells, 100px blocks, grey lines at half and quarter strength. */
export const SB_GRID = {
  backgroundImage: [
    'linear-gradient(rgba(130,130,130,0.5) 1px, transparent 1px)',
    'linear-gradient(90deg, rgba(130,130,130,0.5) 1px, transparent 1px)',
    'linear-gradient(rgba(130,130,130,0.25) 1px, transparent 1px)',
    'linear-gradient(90deg, rgba(130,130,130,0.25) 1px, transparent 1px)'
  ].join(', '),
  backgroundSize: '100px 100px, 100px 100px, 20px 20px, 20px 20px',
  backgroundPosition: '-1px -1px, -1px -1px, -1px -1px, -1px -1px'
}
