/**
 * The surface of everything that floats above the editor: popovers, menus, lists, pickers,
 * and cards. Forevector: the measured popup, the panel grey with no border of its own; its edge is
 * a 1px ring inside the shadow (`--fv-shadow-menu`), radius 12.5. Menus and lists also take the
 * translucent grey and re-point the panel slots through `role="menu"` and `data-surface="menu"`
 * (forevector/chrome.css).
 */
export const floatingSurface =
  'rounded-[0.78125rem] border-0 bg-popup text-gray-1 shadow-(--fv-shadow-menu)'

/**
 * Aura's flyout motion (`.ui-flyout-motion`, interface.css:518): it grows in from 97% over 150ms
 * eased out and fades away over 100ms eased in, and stays still when motion is reduced.
 */
export const floatingMotion =
  'animate-in fade-in-0 zoom-in-97 duration-150 ease-out data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-100 data-[state=closed]:ease-in motion-reduce:animate-none'

/**
 * A one-line tooltip. Forevector: the measured tooltip (panel-spec § 18a), the lighter translucent
 * grey blurred 12 behind, a 1px outline just inside its edge (`--color-tooltip-border`, none in
 * light), radius 7.5, its own text colour and drop shadow.
 */
export const tooltipSurface =
  'rounded-(--fv-radius-tooltip) border-0 bg-tooltip text-on-tooltip shadow-(--fv-shadow-tooltip) outline-1 -outline-offset-1 outline-tooltip-border outline-solid backdrop-blur-md'
