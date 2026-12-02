import { focusStyles } from '@open-pencil/theme'

export default {
  slots: {
    choices: 'flex flex-col gap-2',
    choice: [
      'group flex w-full items-center gap-3 rounded-lg border border-border bg-panel-field px-3 py-2.5 text-start hover:bg-panel-field-hover data-[state=checked]:border-panel-focus data-[state=checked]:bg-panel-selected-muted',
      focusStyles.ring
    ],
    choiceIcon:
      'flex size-8 shrink-0 items-center justify-center rounded-md bg-panel text-muted group-data-[state=checked]:text-primary',
    choiceBody: 'min-w-0 flex-1',
    choiceLabel: 'block text-xs font-medium text-surface',
    choiceDescription: 'mt-0.5 block truncate text-2xs text-muted',
    choiceMark:
      'size-3.5 shrink-0 rounded-full border border-border group-data-[state=checked]:border-4 group-data-[state=checked]:border-accent',
    /* Forevector: Figma's field label (11/16, weight 550) over a 32px field, 8 apart. */
    address: 'mt-3 flex flex-col gap-2',
    addressAlone: 'flex flex-col gap-2 pt-2',
    addressLabel: 'text-2xs leading-4 font-[550] text-surface',
    /** A problem with what was entered, in color-text-danger under the field. */
    error: 'text-2xs leading-4 text-error',
    stack: 'flex flex-col gap-3 py-2',
    methods: 'flex flex-col gap-2',
    divider: 'flex items-center gap-3 text-2xs text-muted',
    dividerLine: 'h-px flex-1 bg-border',
    note: 'text-2xs leading-4 text-surface',
    switch: 'flex items-center justify-center gap-1 text-2xs leading-4 text-muted',
    verify: 'flex items-start gap-3',
    verifyIcon:
      'flex size-10 shrink-0 items-center justify-center rounded-full bg-panel-field text-muted',
    verifyText: 'pt-1 text-xs leading-relaxed text-muted',
    device: 'flex flex-col items-center gap-3 py-2',
    deviceLabel: 'text-2xs leading-4 font-[550] text-surface',
    deviceStatus: 'flex items-center gap-2 text-2xs text-muted',
    spinner: 'size-3.5 shrink-0 animate-spin motion-reduce:animate-none'
  }
} as const
