/**
 * Forevector: a full-width action button in a properties section, such as Add auto layout and Wrap
 * in auto layout. It is the elevated control, 24 tall with radius 6, its label 12px at weight 500 in
 * gray-1 and its shortcut after it in gray-3, as the measured panel's Add flex button.
 */
const panelActionTheme = {
  slots: {
    root: 'flex h-6 w-full min-w-0 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 bg-control px-2 text-xs font-medium text-gray-1 shadow-(--fv-shadow-control) outline-hidden select-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring active:bg-control-pressed disabled:cursor-default disabled:opacity-50',
    label: 'truncate',
    shortcut: 'shrink-0 font-normal text-gray-3'
  }
}

export type PanelActionTheme = typeof panelActionTheme
export default panelActionTheme
