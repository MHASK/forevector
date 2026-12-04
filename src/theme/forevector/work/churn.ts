/**
 * Forevector: Aura's `Churn` (aura-shared `ui/diff/Churn.tsx`), the one "+N −M" every list, card and
 * diff surface uses: mono, tabular, 12px, its parts 4 apart. In a list it summarises a change and
 * stays on the muted text (`text-3`, interface.css:63); on a diff surface, or for one's own live
 * work, the number is the change itself and takes the green and the red.
 */
export default {
  slots: {
    root: 'inline-flex shrink-0 items-center gap-1 font-mono text-xs whitespace-nowrap tabular-nums',
    added: '',
    removed: ''
  },
  variants: {
    tone: {
      neutral: { root: 'text-muted' },
      diff: { added: 'text-success', removed: 'text-error' },
      active: { added: 'text-success', removed: 'text-error' }
    }
  }
}
