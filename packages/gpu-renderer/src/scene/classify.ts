import { Align, packColor } from '#gpu-renderer/layout'

import type { ColorProfile, Fill, SceneGraph, SceneNode, Stroke } from '@onnich/scene-graph'
import { toExtendedSRGB } from '@onnich/scene-graph/color'
import { nodeCornerRadii } from '@onnich/scene-graph/corners'
import { drawsStroke, strokeSideWeights } from '@onnich/scene-graph/geometry'
import { clipsChildren } from '@onnich/scene-graph/node-defaults'

// How the GPU scene draws each layer. Native layers are instances; a layer it cannot draw yet is
// an island, drawn by the canvas renderer into a texture: only what it paints itself (`own`, its
// children staying native) or with its children (`subtree`).

export type Route = 'native' | 'own' | 'subtree' | 'skip'

export type NativePaint =
  | { kind: 'solid'; color: number }
  | { kind: 'image'; hash: string; fit: boolean; alpha: number }

export interface NativeStroke {
  color: number
  /** Top, right, bottom, left. */
  weights: [number, number, number, number]
  align: Align
}

export type Shape = 'box' | 'ellipse' | 'text' | 'none'

export interface Classified {
  route: Route
  shape: Shape
  paints: NativePaint[]
  strokes: NativeStroke[]
  radii: [number, number, number, number]
  /** Whether it clips its children natively. */
  clips: boolean
  /** Why it is an island, for the dev overlay and the counts. */
  reason: string
}

const BOX_TYPES = new Set([
  'FRAME',
  'RECTANGLE',
  'ROUNDED_RECTANGLE',
  'COMPONENT',
  'INSTANCE',
  'GROUP',
  'SLIDE',
  'SLIDE_ROW',
  'SLIDE_GRID'
])

/** Layers drawn by code of their own, a vector's outline, or FigJam's shapes: islands for now. */
const ISLAND_TYPES = new Set([
  'VECTOR',
  'STAR',
  'POLYGON',
  'LINE',
  'BOOLEAN_OPERATION',
  'CONNECTOR',
  'SHAPE_WITH_TEXT',
  'STICKY'
])

/** Containers whose own painting is their own code (a section's, a variant set's, a spec's). */
const OWN_ISLAND_TYPES = new Set(['SECTION', 'COMPONENT_SET', 'SPEC'])

const NEVER_DRAWN = new Set(['SLICE', 'CODE_COMPONENT'])

const NONE: Classified = {
  route: 'skip',
  shape: 'none',
  paints: [],
  strokes: [],
  radii: [0, 0, 0, 0],
  clips: false,
  reason: ''
}

function normalBlend(paint: Pick<Fill, 'blendMode'>): boolean {
  return !paint.blendMode || paint.blendMode === 'NORMAL' || paint.blendMode === 'PASS_THROUGH'
}

function colorWord(color: Fill['color'], alpha: number, space: ColorProfile): number {
  const c = toExtendedSRGB(color, space)
  return packColor(c.r, c.g, c.b, c.a * alpha)
}

function plainImage(fill: Fill): boolean {
  const mode = fill.imageScaleMode ?? 'FILL'
  if (mode !== 'FILL' && mode !== 'FIT') return false
  if (fill.imageRotation) return false
  const filters = fill.filters
  return !filters || Object.values(filters).every((value) => !value)
}

/** The fills drawn natively, bottom first, or null when one of them is not. */
function nativeFills(
  graph: SceneGraph,
  node: SceneNode,
  alpha: number,
  space: ColorProfile
): NativePaint[] | null {
  const paints: NativePaint[] = []
  for (const fill of node.fills) {
    if (!fill.visible) continue
    if (!normalBlend(fill)) return null
    if (fill.type === 'SOLID') {
      paints.push({ kind: 'solid', color: colorWord(fill.color, fill.opacity * alpha, space) })
    } else if (fill.type === 'IMAGE' && fill.imageHash && plainImage(fill)) {
      if (!graph.images.has(fill.imageHash)) return null
      paints.push({
        kind: 'image',
        hash: fill.imageHash,
        fit: fill.imageScaleMode === 'FIT',
        alpha: fill.opacity * alpha
      })
    } else {
      return null
    }
  }
  return paints
}

function strokeAlign(stroke: Stroke): Align {
  if (stroke.align === 'OUTSIDE') return Align.OUTSIDE
  if (stroke.align === 'CENTER') return Align.CENTER
  return Align.INSIDE
}

/** The strokes drawn natively, or null when one of them is not. */
function nativeStrokes(
  node: SceneNode,
  alpha: number,
  space: ColorProfile,
  sharpCorners: boolean
): NativeStroke[] | null {
  const strokes: NativeStroke[] = []
  for (const stroke of node.strokes) {
    if (!drawsStroke(node, stroke)) continue
    if (stroke.type !== 'SOLID' || !normalBlend(stroke)) return null
    if ((stroke.dashPattern?.length ?? 0) > 0 || node.dashPattern.length > 0) return null
    const align = strokeAlign(stroke)
    // A sharp corner stroked past the edge takes the layer's join, which only miter draws here.
    const join = stroke.join ?? node.strokeJoin
    if (sharpCorners && align !== Align.INSIDE && join !== 'MITER') return null
    const [top, right, bottom, left] = strokeSideWeights(node, stroke)
    strokes.push({
      color: colorWord(stroke.color, stroke.opacity * alpha, space),
      weights: [top, right, bottom, left],
      align
    })
  }
  return strokes
}

function hasVisibleEffects(node: SceneNode): boolean {
  return (
    node.effects.some((effect) => effect.visible) || node.filters.some((filter) => filter.visible)
  )
}

function isolatedBlend(node: SceneNode): boolean {
  return node.blendMode !== 'NORMAL' && node.blendMode !== 'PASS_THROUGH'
}

function plainArc(node: SceneNode): boolean {
  const arc = node.arcData
  if (!arc) return true
  const full = Math.abs(arc.endingAngle - arc.startingAngle - Math.PI * 2) < 1e-4
  return arc.innerRadius === 0 && (full || (arc.startingAngle === 0 && arc.endingAngle === 0))
}

/** Whether a text layer's paints and styles are ones the GPU scene draws: solid, undecorated. */
function plainText(node: SceneNode): boolean {
  if (node.textPathData || node.textPicture) return false
  if (node.textDecoration !== 'NONE') return false
  const visibleFills = node.fills.filter((fill) => fill.visible)
  if (visibleFills.length !== 1 || visibleFills[0].type !== 'SOLID') return false
  if (!normalBlend(visibleFills[0])) return false
  if (node.strokes.some((stroke) => drawsStroke(node, stroke))) return false
  for (const run of node.styleRuns) {
    const style = run.style
    if (style.textDecoration && style.textDecoration !== 'NONE') return false
    if (style.fills) {
      const fills = style.fills.filter((fill) => fill.visible)
      if (fills.length !== 1 || fills[0].type !== 'SOLID' || !normalBlend(fills[0])) return false
    }
  }
  return true
}

interface Layer {
  graph: SceneGraph
  node: SceneNode
  hasChildren: boolean
  world: readonly number[]
  space: ColorProfile
  guides: (node: SceneNode) => boolean
  radii: [number, number, number, number]
}

type IslandRoute = 'own' | 'subtree'

function island(at: Layer, route: IslandRoute, reason: string): Classified {
  return {
    route,
    shape: 'none',
    paints: [],
    strokes: [],
    radii: at.radii,
    clips: route === 'own' && at.hasChildren && clipsChildren(at.node),
    reason
  }
}

/** Islands whatever the layer paints: what it does to its children, or code of its own. */
function layerIsland(at: Layer): [IslandRoute, string] | null {
  const { graph, node, hasChildren: container } = at
  if (hasVisibleEffects(node)) return ['subtree', 'effects']
  if (isolatedBlend(node)) return ['subtree', 'blend']
  if (node.childIds.some((id) => graph.getNode(id)?.isMask === true)) return ['subtree', 'mask']
  if (container && node.opacity < 1) return ['subtree', 'group opacity']
  if (ISLAND_TYPES.has(node.type)) return ['subtree', 'vector']
  // The GPU clips to boxes along the screen's axes.
  const square = at.world[1] === 0 && at.world[3] === 0
  if (container && clipsChildren(node) && !square) return ['subtree', 'turned clip']
  if (OWN_ISLAND_TYPES.has(node.type)) return [container ? 'own' : 'subtree', 'own code']
  return null
}

function classifyText(at: Layer): Classified {
  const w = at.world
  const upright = w[1] === 0 && w[3] === 0 && w[0] > 0 && w[4] > 0
  const even = Math.abs(w[0] - w[4]) <= 1e-6 * Math.max(w[0], w[4])
  if (!upright || !even) return island(at, 'subtree', 'turned text')
  if (!plainText(at.node)) return island(at, 'subtree', 'styled text')
  return { ...NONE, route: 'native', shape: 'text', radii: at.radii }
}

function shapeOf(node: SceneNode): Shape {
  if (node.type === 'ELLIPSE') return 'ellipse'
  return BOX_TYPES.has(node.type) ? 'box' : 'none'
}

/** Why a box or ellipse cannot draw natively whatever it paints, or null. */
function shapeIsland(at: Layer, shape: Shape): [IslandRoute, string] | null {
  const { node, hasChildren: container } = at
  const ownRoute: IslandRoute = container ? 'own' : 'subtree'
  if (shape === 'none') return [ownRoute, node.type.toLowerCase()]
  if (shape === 'ellipse' && !plainArc(node)) return ['subtree', 'arc']
  if (node.cornerSmoothing > 0 && at.radii.some((radius) => radius > 0)) {
    return [container && !clipsChildren(node) ? 'own' : 'subtree', 'smooth corners']
  }
  if (container && at.guides(node)) return ['own', 'layout guides']
  return null
}

function paintsIsland(fills: NativePaint[] | null, strokes: NativeStroke[] | null): string {
  if (!fills) return 'fill'
  return strokes ? '' : 'stroke'
}

function classifyShape(at: Layer): Classified {
  const { node, hasChildren: container } = at
  const shape = shapeOf(node)
  const whole = shapeIsland(at, shape)
  if (whole) return island(at, ...whole)
  const alpha = Math.min(1, Math.max(0, node.opacity))
  const fills = nativeFills(at.graph, node, alpha, at.space)
  const strokes = nativeStrokes(
    node,
    alpha,
    at.space,
    at.radii.some((radius) => radius === 0)
  )
  const ownRoute: IslandRoute = container ? 'own' : 'subtree'
  if (!fills || !strokes) return island(at, ownRoute, paintsIsland(fills, strokes))
  if (shape === 'ellipse') {
    const uniform = strokes.every((s) => s.weights.every((w) => w === s.weights[0]))
    if (!uniform) return island(at, 'subtree', 'ellipse sides')
  }
  // A leaf faded with paints that overlap fades them as one layer.
  if (alpha < 1 && fills.length + strokes.length > 1) return island(at, ownRoute, 'faded paints')
  return {
    route: 'native',
    shape,
    paints: fills,
    strokes,
    radii: at.radii,
    clips: container && clipsChildren(node),
    reason: ''
  }
}

/**
 * How `node` draws. `hasChildren` says whether it has children the scene draws; `world` is its
 * world matrix (a, b, tx, c, d, ty, …), which text needs upright.
 */
export function classify(
  graph: SceneGraph,
  node: SceneNode,
  hasChildren: boolean,
  world: readonly number[],
  space: ColorProfile,
  guides: (node: SceneNode) => boolean = () => false
): Classified {
  if (node.internalOnly || !node.visible || node.isMask || NEVER_DRAWN.has(node.type)) return NONE
  const at: Layer = { graph, node, hasChildren, world, space, guides, radii: nodeCornerRadii(node) }
  const whole = layerIsland(at)
  if (whole) return island(at, ...whole)
  return node.type === 'TEXT' ? classifyText(at) : classifyShape(at)
}
