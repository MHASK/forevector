import { mixColor, PRESENCE_BEVEL, type PresenceBevel } from '@open-pencil/core/canvas'
import { colorToCSS } from '@open-pencil/scene-graph/color'
import type { Color } from '@open-pencil/scene-graph/primitives'

/*
 * Forevector: the canvas's bevel for a person's colour (`canvas/presence/shading.ts`) as CSS, for
 * what the page draws itself in their colour: your own chat bubble and the faces in Layers. The
 * same token values, so a face in the panel and a label on the canvas are lit alike.
 */

/** What the box carries besides the bevel's own lines: its lift, and any ring round it. */
export interface BevelCSSOptions {
  readonly lift?: boolean
  /** A ring outside the rim, as CSS for a box shadow, such as the panel colour between faces. */
  readonly ring?: string
}

/** The background and box shadow that draw `color` in the bevel. */
export function bevelCSS(
  color: Color,
  options: BevelCSSOptions = {},
  bevel: PresenceBevel = PRESENCE_BEVEL
): { backgroundImage: string; backgroundColor: string; boxShadow: string } {
  const top = colorToCSS(mixColor(color, 1, bevel.topTint))
  const base = colorToCSS(color)
  const bottom = colorToCSS(mixColor(color, 0, bevel.bottomShade))
  const band = `min(${bevel.topBand}px, ${bevel.topBandRatio * 100}%)`
  const shadows = [bevel.highlight.css, bevel.edge.css, bevel.rim.css]
  if (options.ring) shadows.push(options.ring)
  if (options.lift) for (const layer of bevel.lift) shadows.push(layer.css)
  return {
    backgroundColor: base,
    backgroundImage: `linear-gradient(to bottom, ${top}, ${base} ${band}, ${bottom})`,
    boxShadow: shadows.join(', ')
  }
}
