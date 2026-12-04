import type { Editor } from '@open-pencil/core'
import type { HandlePosition } from '@open-pencil/core/geometry'
import type { Rect, Vector } from '@open-pencil/scene-graph/primitives'

import {
  aspectDriver,
  atLeastOne,
  signedResizeRect,
  type AspectDriver
} from '#vue/shared/input/resize/rect'
import {
  roundsToPixels,
  snapResizedEdges,
  type ResizeSnapSource
} from '#vue/shared/input/resize/snap'
import { optionalEditorState } from '#vue/shared/input/snap/resolve'

/**
 * Forevector: resizing from the centre, as Figma's ⌥ does. The edges a handle moves follow the
 * pointer and the opposite ones move the same distance the other way, so the box keeps its
 * centre; Shift keeps its proportions as well, around that centre.
 */

function movesLeft(handle: HandlePosition): boolean {
  return handle.includes('w')
}

function movesRight(handle: HandlePosition): boolean {
  return handle.includes('e')
}

function movesTop(handle: HandlePosition): boolean {
  return handle === 'nw' || handle === 'n' || handle === 'ne'
}

function movesBottom(handle: HandlePosition): boolean {
  return handle === 'sw' || handle === 's' || handle === 'se'
}

function centreOf(rect: Rect): Vector {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
}

/** `size` grown from `from` by a whole pixel on each side at a time. */
function evenlyGrown(size: number, from: number): number {
  return from + 2 * Math.round((size - from) / 2)
}

/** A box of `width` × `height` laid around `centre`; signed sizes keep it mirrored. */
function aroundCentre(centre: Vector, width: number, height: number): Rect {
  return { x: centre.x - width / 2, y: centre.y - height / 2, width, height }
}

/** How far a drag of `delta` grows the box on each axis, both sides together. */
function centredGrowth(handle: HandlePosition, delta: Vector): Vector {
  let x = 0
  let y = 0
  if (movesRight(handle)) x = 2 * delta.x
  else if (movesLeft(handle)) x = -2 * delta.x
  if (movesBottom(handle)) y = 2 * delta.y
  else if (movesTop(handle)) y = -2 * delta.y
  return { x, y }
}

/**
 * The box again around `centre`, sized by the edges of `snapped` the handle moved: an edge that
 * met another layer or a guide keeps its place, and the opposite one mirrors it.
 */
function mirroredAroundCentre(handle: HandlePosition, snapped: Rect, centre: Vector): Rect {
  let { width, height } = snapped
  if (movesRight(handle)) width = 2 * (snapped.x + snapped.width - centre.x)
  else if (movesLeft(handle)) width = 2 * (centre.x - snapped.x)
  if (movesBottom(handle)) height = 2 * (snapped.y + snapped.height - centre.y)
  else if (movesTop(handle)) height = 2 * (centre.y - snapped.y)
  return aroundCentre(centre, Math.max(1, width), Math.max(1, height))
}

/** The edge a ratio-kept drag snaps by: the one its driving side moves. */
function drivingEdge(handle: HandlePosition, driver: AspectDriver): HandlePosition {
  if (handle.length === 1) return handle
  if (driver === 'width') return movesLeft(handle) ? 'w' : 'e'
  return movesTop(handle) ? 'n' : 's'
}

/**
 * The box a handle drag gives a layer or a selection resized from its centre, with signed sizes:
 * dragged past the centre it comes out mirrored where the pointer puts it; otherwise its moving
 * edges snap, and on the pixel grid each side grows by whole pixels so its edges stay whole.
 */
export function centredResizedRect(
  handle: HandlePosition,
  origRect: Rect,
  delta: Vector,
  aspect: number | null,
  source: ResizeSnapSource,
  editor: Editor,
  disableSnapping: boolean
): Rect {
  if (delta.x === 0 && delta.y === 0) return origRect
  const centre = centreOf(origRect)
  const growth = centredGrowth(handle, delta)
  const width = origRect.width + growth.x
  const height = origRect.height + growth.y
  if (width <= 0 || height <= 0) {
    optionalEditorState(editor)?.snapGuides.splice(0)
    const signed = signedResizeRect(handle, origRect, 2 * delta.x, 2 * delta.y, aspect)
    return aroundCentre(centre, atLeastOne(signed.width), atLeastOne(signed.height))
  }
  const pixels = roundsToPixels(editor) && !disableSnapping
  const grow = (size: number, from: number) => (pixels ? evenlyGrown(size, from) : size)
  if (aspect === null) {
    const rect = aroundCentre(
      centre,
      Math.max(1, grow(width, origRect.width)),
      Math.max(1, grow(height, origRect.height))
    )
    const snapped = snapResizedEdges(handle, rect, source, editor, disableSnapping)
    return mirroredAroundCentre(handle, snapped, centre)
  }
  const driver = aspectDriver(handle, width, height, aspect)
  const sized = (driven: number) => {
    const driverSize = Math.max(
      driver === 'width' ? Math.max(1, aspect) : Math.max(1, 1 / aspect),
      driven
    )
    const follower = driver === 'width' ? driverSize / aspect : driverSize * aspect
    return driver === 'width'
      ? aroundCentre(centre, driverSize, grow(follower, origRect.height))
      : aroundCentre(centre, grow(follower, origRect.width), driverSize)
  }
  const rect =
    driver === 'width' ? sized(grow(width, origRect.width)) : sized(grow(height, origRect.height))
  const edge = drivingEdge(handle, driver)
  const snapped = snapResizedEdges(edge, rect, source, editor, disableSnapping)
  const met = mirroredAroundCentre(edge, snapped, centre)
  return sized(driver === 'width' ? met.width : met.height)
}
