/**
 * Forevector: Figma UI3's section (research/figma-design-panel.md at the Forevector root): rows 16
 * in from the start and 8 from the end, a 40px header whose 11/16 title weighs 550 and turns
 * secondary while the section is empty, 24px header buttons 4 apart, 16 under the last field, and
 * a 1px #444 line closing it. An empty section is its header alone.
 */
const panelSectionTheme = {
  slots: {
    root: 'group/section border-b border-border ps-4 pe-2 pb-4 text-surface data-[disabled]:opacity-60 data-[empty]:pb-0',
    header: 'flex h-10 min-w-0 items-center gap-1.5',
    title:
      'min-w-0 flex-1 cursor-default truncate border-0 bg-transparent p-0 text-start text-2xs leading-4 font-[550] text-surface group-data-[empty]/section:text-muted',
    actions:
      'flex h-6 shrink-0 items-center justify-end gap-1 [&_[data-slot=icon-button]]:size-6 [&_[data-slot=icon-button]]:rounded-[0.3125rem]',
    // A row's field sits 4 under the header; a labelled row's label starts right under it.
    body: 'min-w-0 pt-1 data-[state=closed]:hidden [&>[data-panel-field-group]:first-child]:-mt-1'
  }
}

export type PanelSectionTheme = typeof panelSectionTheme
export default panelSectionTheme
