/**
 * Forevector: one-click connect's preview dialogs (Settings > AI, "Connect a terminal agent"), in
 * the settings dialogs' Aura values: a muted 12px label over each value, the file's path and the
 * change in the mono face, the change in a bordered field box (Aura's input surface) with added
 * lines in the success colour and removed ones in the error colour, as Aura's diff colours them.
 */
export default {
  slots: {
    field: 'flex flex-col gap-1',
    label: 'text-xs leading-4 text-muted',
    path: 'font-mono text-xs leading-5 break-all text-surface select-text',
    note: 'text-sm leading-5 text-muted',
    option: 'flex items-start justify-between gap-3',
    optionText: 'flex min-w-0 flex-col gap-0.5',
    optionLabel: 'text-sm leading-5 text-surface',
    code: 'max-h-72 overflow-auto rounded border border-border bg-input py-2 font-mono text-2xs leading-4 select-text',
    row: 'flex gap-2 px-3 whitespace-pre text-muted data-[kind=add]:text-success data-[kind=remove]:text-error',
    sign: 'w-2 shrink-0 select-none',
    gap: 'px-3 text-muted select-none',
    output: 'px-3 whitespace-pre-wrap text-muted'
  }
} as const
