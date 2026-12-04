import { EditorView } from '@codemirror/view'

/**
 * The chat's message field. Forevector: Aura's composer field (aura-shell
 * `components/ui/interface.css` 1185-1213, `.ui-composer textarea`): 14px at 1.5 and weight 350,
 * padded 4 16 4 18, at least 88 tall and scrolling past 188, the placeholder in `--ui-faint`. The
 * field's 12 above and 48 below, which keeps the footer's row clear, are the host's
 * (`theme/forevector/chat/composer.ts`). The `@` and `/` list is drawn by the composer as Aura's,
 * so CodeMirror's own is not shown.
 */
export function chatComposerTheme(dark: boolean) {
  return EditorView.theme(
    {
      '&': {
        fontSize: '14px',
        fontWeight: '350',
        color: 'var(--color-surface)'
      },
      '&.cm-focused': { outline: 'none' },
      '.cm-scroller': {
        fontFamily: 'inherit',
        lineHeight: '1.5',
        minHeight: '88px',
        maxHeight: '188px',
        overflowX: 'hidden',
        overflowY: 'auto'
      },
      '.cm-content': {
        padding: '4px 16px 4px 18px',
        minWidth: '0',
        caretColor: 'var(--color-surface)',
        overflowWrap: 'anywhere'
      },
      '.cm-line': { padding: '0' },
      '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--color-surface)' },
      '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
        backgroundColor: 'color-mix(in srgb, var(--color-accent) 22%, transparent)'
      },
      '.cm-placeholder': { color: 'var(--color-faint)' },
      '.cm-content[aria-disabled="true"]': { opacity: '0.6', cursor: 'not-allowed' },
      // The composer draws the list as Aura's, and the field points assistive technology at it.
      '.cm-tooltip.cm-tooltip-autocomplete': { display: 'none' }
    },
    { dark }
  )
}
