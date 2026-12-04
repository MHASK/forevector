import type { SceneNode, Stroke } from '@open-pencil/scene-graph'

import { svg, type SVGNode } from './node'
import { boxOutlinePath, nodeOutlinePath, round } from './paths'

type Attrs = Record<string, string | number | undefined>

/**
 * Forevector: the outline of a box or ellipse moved out by `shift` on every side (in when it is
 * negative), corners following; null for any other shape, whose stroke keeps its clip.
 */
function movedOutline(node: SceneNode, shift: number): string | null {
  const width = node.width + shift * 2
  const height = node.height + shift * 2
  if (width <= 0 || height <= 0) return null
  switch (node.type) {
    case 'ELLIPSE':
      return node.arcData ? null : nodeOutlinePath({ ...node, width, height })
    case 'LINE':
    case 'VECTOR':
    case 'BOOLEAN_OPERATION':
    case 'SHAPE_WITH_TEXT':
    case 'POLYGON':
    case 'STAR':
      return null
    default: {
      const corner = (radius: number) => (radius > 0 ? Math.max(0, radius + shift) : 0)
      return boxOutlinePath({
        ...node,
        width,
        height,
        cornerRadius: corner(node.cornerRadius),
        topLeftRadius: corner(node.topLeftRadius),
        topRightRadius: corner(node.topRightRadius),
        bottomRightRadius: corner(node.bottomRightRadius),
        bottomLeftRadius: corner(node.bottomLeftRadius)
      })
    }
  }
}

/**
 * Forevector: Figma's "Simplify stroke": an inside or outside stroke on a box or ellipse as a
 * plain stroke centred on the outline moved in or out by half its weight, with no clip or mask, so
 * the SVG stays editable. Null where the shape or uneven side weights need the exact clip.
 */
export function simplifiedStrokeElement(
  node: SceneNode,
  stroke: Stroke,
  strokeAttrs: Attrs
): SVGNode | null {
  if (stroke.align === 'CENTER' || node.independentStrokeWeights) return null
  const shift = stroke.align === 'INSIDE' ? -stroke.weight / 2 : stroke.weight / 2
  const outline = movedOutline(node, shift)
  if (!outline) return null
  return svg('path', {
    d: outline,
    transform: `translate(${round(-shift)} ${round(-shift)})`,
    fill: 'none',
    ...strokeAttrs,
    'stroke-width': round(stroke.weight)
  })
}
