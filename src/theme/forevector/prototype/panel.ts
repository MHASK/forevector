import { focusStyles, panelFieldBase } from '@open-pencil/theme'

/**
 * Forevector: the Prototype tab, in Aura's panel controls and Figma UI3's structure. An
 * interaction is a 24px field-like row, as a fill's: the trigger in the text colour, then where it
 * goes in the muted one; it opens its details beside the panel, a 240px popover of label-over-
 * field groups 8 apart (`theme/panel/field/group`). Text fields are Aura's 24px panel input.
 */
export const prototypePanelTheme = {
  slots: {
    body: 'flex-1 overflow-x-hidden overflow-y-auto pb-4',
    list: 'flex flex-col gap-0.5',
    row: [
      panelFieldBase,
      'flex w-full items-center gap-1.5 px-1.5 text-start text-2xs hover:bg-panel-field-hover',
      focusStyles.ring
    ],
    rowIcon: 'size-3.5 shrink-0 text-muted',
    rowTrigger: 'shrink-0 text-surface',
    rowTarget: 'min-w-0 flex-1 truncate text-muted',
    popover: 'flex w-60 max-w-[calc(100vw-1rem)] flex-col',
    header: 'flex h-10 items-center justify-between border-b border-border ps-3 pe-1.5',
    title: 'text-xs font-semibold text-surface',
    details: 'flex flex-col gap-2 p-3',
    check: 'flex items-center gap-2 text-2xs text-surface',
    input:
      'min-w-0 flex-1 self-stretch border-0 bg-transparent p-0 text-2xs text-surface outline-none placeholder:text-muted',
    note: 'px-4 py-1 text-2xs text-muted',
    pair: 'grid grid-cols-2 gap-1.5'
  }
} as const
