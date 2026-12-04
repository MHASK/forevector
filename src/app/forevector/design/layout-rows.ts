import type { LayoutSizing, NodeType, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { CONSTRAINT_PARENT_TYPES } from '@open-pencil/scene-graph/constraints'
import { isGeneratedFrame } from '@open-pencil/scene-graph/generated'
import { FITTED_CONTAINER_TYPES } from '@open-pencil/scene-graph/node-defaults'

/**
 * Which rows the Layout section shows for a layer, from the layer and the frame it sits in. The
 * panel shows a row only where it applies, as the reference does: a child of an auto layout gets
 * the Absolute position checkbox; in flow, its X and Y are read-only and it aligns itself in the
 * auto layout instead of taking the head's alignments and constraints; Fill appears only where
 * there is a parent to fill; the auto layout rows only with auto layout on; truncation only where
 * the text has a width to cut at. Pure, so the rules are tested here rather than read out of
 * templates.
 */

/** What the rules read of a layer. */
export type LayoutLayer = Pick<
  SceneNode,
  | 'type'
  | 'layoutMode'
  | 'layoutPositioning'
  | 'layoutWrap'
  | 'textAutoResize'
  | 'textTruncation'
  | 'maxWidth'
>

/** What they read of the layer it sits in. */
export type LayoutParent = Pick<SceneNode, 'type' | 'layoutMode'>

export interface LayoutPlace {
  layer: LayoutLayer
  /** The layer's parent; null for a layer on the page. */
  parent: LayoutParent | null
  /**
   * Where the layer's constraints come from when that is not its own parent: for a layer in
   * groups, the parent of the outermost group and that group's positioning, as in Figma.
   */
  host?: { parent: LayoutParent | null; positioning: SceneNode['layoutPositioning'] }
}

/** The axis an in-flow layer aligns itself along: its auto layout's cross axis. */
export type AlignSelfAxis = 'HORIZONTAL' | 'VERTICAL'

export interface LayoutRows {
  /** The Absolute position checkbox, for a child of an auto layout. */
  positioning: boolean
  /** Its auto layout places the layer, so X and Y only report where. */
  inFlow: boolean
  /** The cross axis an in-flow layer can align itself along; null in a grid or out of flow. */
  alignSelf: AlignSelfAxis | null
  /** The head's six alignments can move the layer. */
  align: boolean
  /** X and Y take a typed position. */
  moves: boolean
  /** Horizontal and vertical constraints with the pin pad. */
  constraints: boolean
  /** The sizings the W and H menus offer, in Figma's order. */
  sizing: readonly LayoutSizing[]
  /** Min and max width and height. */
  sizeLimits: boolean
  /** Auto width | Auto height | Fixed. */
  textResize: boolean
  /** The auto layout block that is on, or null without one. */
  autoLayout: 'FLEX' | 'GRID' | null
  /** The full-width Add auto layout button, for a frame without one. */
  addAutoLayout: boolean
  /** Wrap in auto layout, for a layer that cannot hold one. */
  wrapInAutoLayout: boolean
  /** The flex wrap toggle. */
  flexWrap: boolean
  /** The gap between wrapped lines. */
  crossGap: boolean
  /** Clip content, for frames. */
  clipContent: boolean
  /** Text truncation, where the text has a width to cut at. */
  truncation: boolean
  /** Max lines, under truncation that is on. */
  maxLines: boolean
}

/** Layers that can hold an auto layout and clip their content. */
const LAYOUT_FRAME_TYPES: ReadonlySet<NodeType> = new Set<NodeType>([
  'FRAME',
  'COMPONENT',
  'COMPONENT_SET',
  'INSTANCE'
])

function hasAutoLayout(node: Pick<SceneNode, 'layoutMode'> | null): boolean {
  return node !== null && node.layoutMode !== 'NONE'
}

function crossAxis(parent: LayoutParent): AlignSelfAxis | null {
  if (parent.layoutMode === 'VERTICAL') return 'HORIZONTAL'
  if (parent.layoutMode === 'HORIZONTAL') return 'VERTICAL'
  return null
}

/** Fill only in an auto layout flow; Hug only for an auto layout frame or text in one. */
function sizingFor(layer: LayoutLayer, inAutoLayout: boolean, inFlow: boolean): LayoutSizing[] {
  const own = hasAutoLayout(layer)
  if (!inAutoLayout && !own) return ['FIXED']
  const sizing: LayoutSizing[] = ['FIXED']
  if (own || layer.type === 'TEXT') sizing.push('HUG')
  if (inFlow) sizing.push('FILL')
  return sizing
}

function constrained(place: LayoutPlace): boolean {
  const host = place.host ?? { parent: place.parent, positioning: place.layer.layoutPositioning }
  if (!host.parent || !CONSTRAINT_PARENT_TYPES.has(host.parent.type)) return false
  return !hasAutoLayout(host.parent) || host.positioning === 'ABSOLUTE'
}

/** Text cuts only at a width it keeps: a fixed width, or an auto width with a max width. */
function truncates(layer: LayoutLayer): boolean {
  if (layer.type !== 'TEXT') return false
  return layer.textAutoResize !== 'WIDTH_AND_HEIGHT' || layer.maxWidth != null
}

export function layoutRows(place: LayoutPlace): LayoutRows {
  const { layer, parent } = place
  const inAutoLayout = parent !== null && hasAutoLayout(parent)
  const inFlow = inAutoLayout && layer.layoutPositioning !== 'ABSOLUTE'
  const frame = LAYOUT_FRAME_TYPES.has(layer.type)
  const offersAutoLayout = frame && !isGeneratedFrame(layer)
  const own = offersAutoLayout && hasAutoLayout(layer)
  const flex = own && layer.layoutMode !== 'GRID'
  const truncation = truncates(layer)
  return {
    positioning: inAutoLayout,
    inFlow,
    alignSelf: inFlow ? crossAxis(parent) : null,
    align: !inFlow,
    moves: !inFlow,
    constraints: constrained(place),
    sizing: sizingFor(layer, inAutoLayout, inFlow),
    sizeLimits: inAutoLayout || hasAutoLayout(layer) || layer.type === 'TEXT',
    textResize: layer.type === 'TEXT',
    autoLayout: own ? (flex ? 'FLEX' : 'GRID') : null,
    addAutoLayout: offersAutoLayout && !own,
    wrapInAutoLayout: !offersAutoLayout,
    flexWrap: flex,
    crossGap: flex && layer.layoutWrap === 'WRAP',
    clipContent: frame,
    truncation,
    maxLines: truncation && layer.textTruncation === 'ENDING'
  }
}

/**
 * The rows for several layers at once: a row shows when it applies to every layer, except that X,
 * Y and the head's alignments stay while any layer can still move.
 */
export function selectionLayoutRows(places: readonly LayoutPlace[]): LayoutRows | null {
  const rows = places.map(layoutRows)
  const first = rows.at(0)
  if (!first) return null
  if (rows.length === 1) return first
  const every = (key: keyof LayoutRows) => rows.every((row) => row[key] === true)
  const axis = first.alignSelf
  return {
    positioning: every('positioning'),
    inFlow: every('inFlow'),
    alignSelf: axis && rows.every((row) => row.alignSelf === axis) ? axis : null,
    align: rows.some((row) => row.align),
    moves: rows.some((row) => row.moves),
    constraints: every('constraints'),
    sizing: first.sizing.filter((value) => rows.every((row) => row.sizing.includes(value))),
    sizeLimits: every('sizeLimits'),
    textResize: every('textResize'),
    autoLayout: rows.every((row) => row.autoLayout === first.autoLayout) ? first.autoLayout : null,
    addAutoLayout: every('addAutoLayout'),
    wrapInAutoLayout: every('wrapInAutoLayout'),
    flexWrap: every('flexWrap'),
    crossGap: every('crossGap'),
    clipContent: every('clipContent'),
    truncation: every('truncation'),
    maxLines: every('maxLines')
  }
}

/** A layer's place, read from the graph: its parent, and for a layer in groups the frame outside. */
export function layoutPlace(graph: Pick<SceneGraph, 'getNode'>, node: SceneNode): LayoutPlace {
  const parentOf = (layer: SceneNode) =>
    (layer.parentId ? graph.getNode(layer.parentId) : undefined) ?? null
  const parent = parentOf(node)
  if (!parent || !FITTED_CONTAINER_TYPES.has(parent.type)) return { layer: node, parent }
  let outer: SceneNode = parent
  let around = parentOf(parent)
  while (around && FITTED_CONTAINER_TYPES.has(around.type)) {
    outer = around
    around = parentOf(around)
  }
  return {
    layer: node,
    parent,
    host: { parent: around, positioning: outer.layoutPositioning }
  }
}
