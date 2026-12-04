/**
 * How a control shows keyboard focus. A field shows it on its own outline (`panelFieldBase`), so
 * rows of fields stay aligned; every other control takes `ring`. Content regions that cannot draw
 * outside themselves, such as a tab's panel or a list row, take `ringInset`. Small round controls
 * take `ringStrong`, a 2px ring: slider thumbs, and swatches, whose selection ring turns the focus
 * colour while focused rather than gaining a second ring.
 *
 * Forevector: the measured controls' focus, a 2px solid outline on the control's own edge in the
 * focus blue (`--color-ring`, which forevector/chrome.css points at `--color-focus`), no glow; a
 * row draws it 2px inside. An outline draws in forced-colors modes too, where box shadows are
 * dropped.
 */
export const focusStyles = {
  ring: 'focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-solid focus-visible:outline-ring',
  ringInset:
    'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring',
  ringStrong: 'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring'
} as const
