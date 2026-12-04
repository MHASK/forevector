/**
 * Forevector: your own cursor chat bubble, at your pointer where the others see it on their
 * canvas, drawn as the canvas draws theirs (`packages/core/src/canvas/presence/`): your colour in
 * the bevel with its layered shadow, white or ink text, the style's radius and padding (all set
 * inline from the same style and tokens), 12.5px text. The hint is the panel's tooltip, once.
 */
export default {
  slots: {
    layer: 'pointer-events-none absolute top-0 inset-s-0 z-10',
    bubble:
      'absolute top-0 inset-s-0 grid w-max max-w-[14.75rem] origin-top-left text-[0.78125rem] leading-[1.0625rem] will-change-transform',
    // The field and a copy of its text share one cell, so the bubble grows with what is typed and
    // wraps where the canvas wraps it for everyone else.
    mirror: 'invisible col-start-1 row-start-1 pe-1 break-words whitespace-pre-wrap',
    input:
      'col-start-1 row-start-1 size-full min-w-6 resize-none overflow-hidden border-0 bg-transparent p-0 text-inherit outline-none placeholder:text-inherit placeholder:opacity-60',
    sent: 'col-start-1 row-start-1 break-words whitespace-pre-wrap',
    hint: 'absolute top-0 inset-s-0 rounded-md border border-tooltip-border bg-tooltip px-1.5 py-0.5 text-[0.6875rem] whitespace-nowrap text-gray-2 shadow-(--fv-tooltip-shadow)'
  }
} as const

/** How the bubble comes and goes: a quick fade and settle in, a slower fade out. */
export const cursorChatTransition = {
  enterActiveClass:
    'transition-[opacity,scale] duration-150 ease-out motion-reduce:transition-none',
  enterFromClass: 'opacity-0 scale-95',
  leaveActiveClass: 'transition-opacity duration-300 ease-in motion-reduce:transition-none',
  leaveToClass: 'opacity-0'
} as const
