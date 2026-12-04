import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: Replace color, an Aura form dialog: the colours to choose from as a bordered list of
 * 28px rows (Aura's menu rows: radius 4, the 5% lift under the pointer and while chosen), each a
 * swatch, its hex or variable name in mono, its opacity and how often it is used, muted; under it
 * the new colour as a form's colour field.
 */
export default {
  slots: {
    list: 'flex max-h-56 flex-col gap-0.5 overflow-y-auto rounded-md border border-input-border p-1',
    option: [
      'flex min-h-7 w-full shrink-0 cursor-default items-center gap-2 rounded px-2 py-1 text-start text-sm text-surface outline-none hover:bg-hover aria-checked:bg-hover',
      focusStyles.ringInset
    ],
    swatch: 'size-3.5 shrink-0 rounded-sm',
    label: 'min-w-0 flex-1 truncate font-mono text-xs',
    opacity: 'shrink-0 font-mono text-xs text-muted tabular-nums',
    count: 'shrink-0 text-xs text-muted tabular-nums',
    empty: 'px-2 py-3 text-sm text-muted'
  }
} as const
