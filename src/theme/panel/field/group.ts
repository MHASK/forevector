const panelFieldGroupTheme = {
  slots: {
    root: 'min-w-0',
    // Forevector: the measured sub-label (Fit, Type, Scale): 11px at weight 465 on a 16px line,
    // 4 above the row it names; the rows under it keep the panel's 8px gaps.
    label: 'mb-1 flex h-4 items-center truncate text-2xs font-caption text-gray-2',
    container: 'flex min-w-0 flex-col gap-2'
  }
}

export type PanelFieldGroupTheme = typeof panelFieldGroupTheme
export default panelFieldGroupTheme
