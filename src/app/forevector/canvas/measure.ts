/**
 * Measuring with Option (Alt) held, as Figma does: with something selected, the distances from it
 * to the layer under the pointer show as red lines with their values, that layer is outlined in
 * red, and where the measured layer sits off to one side its edge is carried on as a dashed line
 * to meet the measurement. Over the selection itself, or nothing else, it measures to the parent
 * (an element's parent, else its artboard). It works across artboards, and for a selected artboard
 * or note too. Everything is in world coordinates.
 */
import { computed } from 'vue'

import { distancesBetween, pointer, type Distance } from './spacing'
import {
  boardSpec,
  dragging,
  editingElement,
  hovered,
  revision,
  selectedBoard,
  selectedElement,
  selectionRect,
  type Rect
} from './state'

export interface Measurement {
  target: Rect
  lines: Distance[]
  /** Dashed lines carrying the measured layer's edge on to where a distance meets it. */
  extensions: Distance[]
}

function boardRect(board: string): Rect | null {
  const spec = boardSpec(board)
  return spec ? { x: spec.x, y: spec.y, w: spec.w, h: spec.h } : null
}

/** An element's box on the canvas. */
function worldRect(board: string, element: Element): Rect | null {
  const spec = boardSpec(board)
  if (!spec) return null
  const box = element.getBoundingClientRect()
  return { x: spec.x + box.x, y: spec.y + box.y, w: box.width, h: box.height }
}

/** What the selection is measured against, given where the pointer is. */
function measuredRect(board: string): Rect | null {
  const element = selectedElement.value
  const under = hovered.value?.board === board ? hovered.value.element : null
  // A selected artboard or note: the artboard under the pointer, unless it is the selection.
  if (!element) return board === selectedBoard.value ? null : boardRect(board)
  if (board !== selectedBoard.value) return under ? worldRect(board, under) : boardRect(board)
  if (under && under !== element && !element.contains(under) && !under.contains(element))
    return worldRect(board, under)
  // Over the selection, its ancestors or the artboard's background: its parent.
  if (under && under !== element && under.contains(element)) return worldRect(board, under)
  const parent = element.parentElement
  if (parent && parent.localName !== 'body' && parent.localName !== 'html')
    return worldRect(board, parent)
  return boardRect(board)
}

/** Where a distance line misses the measured layer, the dashed line that carries its edge on. */
function extensionOf(line: Distance, target: Rect): Distance | null {
  const start = line.axis === 'x' ? target.y : target.x
  const end = start + (line.axis === 'x' ? target.h : target.w)
  if (line.at >= start && line.at <= end) return null
  // The end of the line that lies on the target's edge.
  const edges =
    line.axis === 'x' ? [target.x, target.x + target.w] : [target.y, target.y + target.h]
  const at = edges.includes(line.to) ? line.to : line.from
  const across = line.axis === 'x' ? 'y' : 'x'
  return line.at < start
    ? { axis: across, at, from: line.at, to: start }
    : { axis: across, at, from: end, to: line.at }
}

export const measurement = computed<Measurement | null>(() => {
  void revision.value
  const at = pointer.value
  if (!at?.alt || dragging.value || editingElement.value) return null
  const selected = selectionRect()
  if (!selected) return null
  const target = measuredRect(at.board)
  if (!target) return null
  const lines = distancesBetween(selected, target)
  const extensions = lines.flatMap((line) => extensionOf(line, target) ?? [])
  return { target, lines, extensions }
})
