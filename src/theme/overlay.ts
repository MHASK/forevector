/**
 * The surface of everything that floats above the editor: popovers, menus, lists, pickers,
 * and cards. Forevector: Figma's radius-large (13px) and menu-panel elevation, with no outline ring;
 * menus and lists add Figma's dark menu colour through `data-surface="menu"` (figma-ui3.css).
 */
export const floatingSurface = 'rounded-[0.8125rem] bg-panel text-surface shadow-(--menu-shadow)'

/**
 * A one-line tooltip. Forevector: Figma's tooltip, dark in both themes, radius-medium (5px) and
 * the tooltip elevation (research/figma-overlays.md).
 */
export const tooltipSurface =
  'rounded-[0.3125rem] bg-(--fv-tooltip-bg) text-white shadow-(--fv-tooltip-shadow)'
