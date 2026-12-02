/**
 * The agent panel's shared looks, measured from a design tool's compact agent panel
 * (`research/figma-agent.md`) on Claude Design's layout (`research/claude-design-agent.md`).
 */

/** A layer chip: the selection in the prompt box, a request's target, an artboard an answer names. */
export const AGENT_CHIP =
  'inline-flex h-5 max-w-full min-w-0 items-center gap-1 rounded-[0.3125rem] bg-[#394360] px-1 align-middle text-[0.75rem] leading-4 font-medium text-[#7CC4F8]'

/** A 24px icon button in the panel's header and the prompt box's row. */
export const AGENT_ICON_BUTTON =
  'grid size-6 shrink-0 place-items-center rounded-[0.3125rem] text-white/80 outline-none hover:bg-white/10 focus-visible:ring-1 focus-visible:ring-[#0c8ce9] data-[state=open]:bg-white/10'

/** A line of small print: the status line, "Edited", a queued request's label. */
export const AGENT_META = 'text-[0.6875rem] leading-4 font-medium text-white/60'
