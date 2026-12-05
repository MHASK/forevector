import { compositeOver, readableForeground } from '@onnich/scene-graph/color'
import { WHITE } from '@onnich/scene-graph/constants'
import type { Color } from '@onnich/scene-graph/primitives'

export function canvasLabelForeground(background: Color, canvasBackground: Color = WHITE): Color {
  return readableForeground(compositeOver(background, canvasBackground))
}
