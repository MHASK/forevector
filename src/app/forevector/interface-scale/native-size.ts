/**
 * Forevector: what keeps a part of the page at the window's own size under the interface scale.
 * The scale zooms the whole page natively (`./state`), but the macOS window buttons stay where
 * the window draws them, so the tab strip, and anything else that lines up with them, undoes it.
 * The root carries the scale as a factor; outside the desktop app it is never set, so the
 * fallbacks below leave everything as it is.
 */

/** The custom property on the root element holding the scale as a factor: `1.5` for 150%. */
export const INTERFACE_SCALE_PROPERTY = '--fv-interface-scale'

/** The `zoom` that shows an element and everything in it at 100% whatever the scale. */
export const NATIVE_SIZE_ZOOM = `calc(1 / var(${INTERFACE_SCALE_PROPERTY}, 1))`

/** `px` as a length that stays that many pixels on screen, for an element the scale zooms. */
export function nativeSizePx(px: number): string {
  return `calc(${px}px / var(${INTERFACE_SCALE_PROPERTY}, 1))`
}

/** Puts `percent` on the root for the two above. */
export function applyInterfaceScaleProperty(percent: number): void {
  document.documentElement.style.setProperty(INTERFACE_SCALE_PROPERTY, String(percent / 100))
}
