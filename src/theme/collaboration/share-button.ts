import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: Share is the measured top bar's one button, an elevated 24px control: the control
 * wash and its bevel shadow, radius 6, padded 8, its word 12/12 at weight 500 in gray-1, pressing
 * to the pressed wash. Its glyph stays for assistive layouts but is not drawn, as the measured
 * button carries only the word. Joining keeps the warning wash so the wait reads.
 */
export default {
  base: [
    'flex h-6 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 px-2 text-xs leading-3 font-medium whitespace-nowrap transition-[background-color] duration-150 motion-reduce:transition-none [&_svg]:hidden',
    focusStyles.ring
  ],
  variants: {
    connection: {
      idle: 'bg-control text-gray-1 shadow-(--fv-shadow-control) active:bg-control-pressed',
      joining:
        'animate-pulse motion-reduce:animate-none bg-warning-bg text-warning shadow-(--fv-shadow-control)',
      // Still a share action when connected; the other faces show the room is live.
      connected: 'bg-control text-gray-1 shadow-(--fv-shadow-control) active:bg-control-pressed'
    }
  },
  defaultVariants: { connection: 'idle' }
} as const
