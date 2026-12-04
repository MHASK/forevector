/** A labelled form control with its error or hint underneath. */
export default {
  slots: {
    root: 'flex flex-col gap-2',
    labelRow: 'flex items-center justify-between',
    label: 'font-medium data-[hidden=true]:sr-only',
    hint: 'text-muted',
    error: 'text-error'
  },
  variants: {
    size: {
      /**
       * Dialogs and panels. Forevector: Aura's field (`ui/field.tsx`, `.ui-label`): the label 14/20
       * at weight 450 in the text colour, 8 above its control; the hint and error 12/16 under it.
       */
      md: {
        label: 'text-sm leading-5 font-[450] text-surface',
        hint: 'text-xs leading-4',
        error: 'text-xs leading-4'
      },
      /** A Cloud server's own sign-in pages. */
      lg: { label: 'text-sm text-surface', hint: 'text-xs', error: 'text-xs' }
    }
  },
  defaultVariants: { size: 'md' as const }
}
