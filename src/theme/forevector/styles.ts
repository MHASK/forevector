/**
 * Forevector: making and managing local styles, laid out as Figma UI3's style picker, style
 * editor and Local styles list (research/figma-variables-libraries.md §3 at the Forevector root),
 * in Aura's colours. A style row is 30 tall with its 16px swatch or "Ag" 8 before the name; a
 * folder's rows sit in 24 more; the editor is 304 wide, its fields the panel's 24.
 */

/** A style's leading mark: a round swatch, "Ag", or a muted icon. */
export const styleSwatch = {
  slots: {
    root: 'flex size-4 shrink-0 items-center justify-center',
    paint: 'size-4 shrink-0 rounded-full ring-1 ring-surface/10 ring-inset',
    glyph: 'text-2xs leading-4 font-semibold text-surface',
    icon: 'size-3.5 text-muted'
  }
}

/** The Local styles list with nothing selected. */
export const styleList = {
  slots: {
    kind: 'flex h-8 items-center ps-4 pe-2 text-2xs leading-4 font-medium text-muted',
    list: 'flex flex-col',
    /** A row's box: the row, its "Edit style" button, and the line a drag drops at. */
    item: 'group/style relative',
    row: 'flex h-7.5 w-full min-w-0 cursor-default items-center gap-2 ps-4 pe-8 text-start text-2xs leading-4 text-surface outline-none select-none group-hover/style:bg-hover focus-visible:bg-hover data-[dragging]:opacity-60 data-[editing]:bg-panel-selected-muted data-[in-folder]:ps-10',
    folder:
      'flex h-7.5 w-full min-w-0 cursor-default items-center gap-2 ps-4 pe-2 text-2xs leading-4 text-surface outline-none select-none hover:bg-hover data-[drop]:bg-panel-selected-muted',
    folderIcon: 'size-4 shrink-0 text-muted',
    name: 'min-w-0 truncate',
    metrics: 'shrink-0 text-muted',
    /** Figma's "Edit style" button, at the row's end while it is hovered. */
    action:
      'absolute inset-e-2 top-1/2 -translate-y-1/2 opacity-0 group-hover/style:opacity-100 focus-visible:opacity-100',
    input:
      'mx-2 my-0.75 h-6 w-[calc(100%-1rem)] rounded border border-panel-focus bg-panel px-1 text-2xs text-surface outline-none',
    dropLine: 'pointer-events-none absolute inset-x-2 z-10 h-0.5 rounded-full bg-primary'
  }
}

/** The style picker's rows and the field of a layer's style. */
export const stylePicker = {
  slots: {
    /** "Select all with this style" and "Edit style" at a row's end while it is highlighted. */
    rowActions:
      'flex shrink-0 items-center opacity-0 group-data-[highlighted]/option:opacity-100 focus-within:opacity-100',
    field:
      'flex h-6 min-w-0 flex-1 items-center gap-2 rounded bg-panel-field ps-1 pe-2 text-start text-2xs text-surface outline-none hover:bg-panel-field-hover focus-visible:ring-1 focus-visible:ring-panel-focus',
    fieldName: 'min-w-0 flex-1 truncate',
    fieldMuted: 'min-w-0 flex-1 truncate text-muted'
  }
}

/** The style editor and create form, in the picker or beside the Local styles list. */
export const styleEditor = {
  slots: {
    root: 'flex min-h-0 flex-col gap-3',
    field: 'flex flex-col gap-1',
    label: 'text-2xs leading-4 font-medium text-muted',
    section: 'flex flex-col gap-1.5',
    sectionHeader: 'flex h-6 items-center justify-between',
    sectionTitle: 'text-2xs leading-4 font-semibold text-surface',
    row: 'flex min-w-0 items-center gap-1',
    preview: 'flex min-h-6 min-w-0 items-center gap-2 text-2xs text-surface',
    previewMuted: 'min-w-0 truncate text-muted',
    footer: 'flex justify-end'
  }
}
