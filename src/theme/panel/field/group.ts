const panelFieldGroupTheme = {
  slots: {
    root: 'min-w-0',
    // Forevector: Figma UI3's field label, 9/14 at weight 500 in secondary on a 16px row, 4 above
    // its field (research/figma-design-panel.md at the Forevector root).
    label: 'mb-1 flex h-4 items-center truncate text-4xs leading-3.5 font-medium text-muted',
    container: 'flex min-w-0 flex-col gap-1.5'
  }
}

export type PanelFieldGroupTheme = typeof panelFieldGroupTheme
export default panelFieldGroupTheme
