import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: Aura's Advanced, its values ported from `settings-advanced.css`:
 *
 * - `.ui-settings-advanced`: 8px under what is above it, a rule, 16px under the rule.
 * - `.ui-settings-advanced-trigger`: the full width, a 16px chevron then the label 8px after it,
 *   14px at weight 500 in the muted colour, the text colour under the pointer or keyboard.
 * - The chevron turns a quarter, over 150ms, while open.
 * - `.ui-settings-advanced-content`: drawn only while open, 16px under the trigger.
 *
 * What it holds are parts of the page in their own sections, so each sits as Aura's `Fold` sets
 * its section (`settings-fold.css`): 8px above its heading.
 */
export default {
  slots: {
    root: 'group/advanced mt-2 border-t border-border pt-4',
    trigger: [
      'flex w-full cursor-pointer items-center gap-2 text-start text-sm font-medium text-muted hover:text-surface focus-visible:text-surface',
      focusStyles.ring
    ],
    icon: 'size-4 shrink-0 transition-transform duration-150 ease-[ease] group-data-[state=open]/advanced:rotate-90 motion-reduce:transition-none rtl:group-data-[state=open]/advanced:-rotate-90',
    content: '',
    body: 'pt-4 [&>[data-slot=settings-section]]:pt-2'
  }
} as const
