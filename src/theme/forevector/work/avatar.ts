/**
 * Forevector: a person's avatar, Aura's `.ui-avatar` (aura-shell `components/ui/interface.css:1639-1660`)
 * value for value: a 40px circle that clips its picture, or their letters at 14px in the text
 * colour on `--ui-muted` (`muted-fill`). In an assignee stack it is Aura's
 * `.ui-assignee-stack .ui-avatar` (`components/ui/assignee-stack.css:9-27`): 20px in a 1px ring of
 * the page colour with 10px capitals, or 16px with 9px ones when dense.
 */
export default {
  slots: {
    root: 'relative inline-flex size-10 shrink-0 overflow-hidden rounded-full',
    image: 'size-full object-cover',
    fallback: 'grid size-full place-items-center bg-muted-fill text-sm text-surface'
  },
  variants: {
    size: {
      default: {},
      stack: { root: 'size-5 border border-canvas', fallback: 'text-3xs uppercase' },
      dense: { root: 'size-4 border border-canvas', fallback: 'text-4xs uppercase' }
    }
  },
  defaultVariants: { size: 'default' }
} as const
