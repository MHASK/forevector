/**
 * Forevector: which layer fields a diff lists, and under what name.
 *
 * - Noise is never recorded nor merged: collapsed state, derived caches.
 * - Bookkeeping is never listed or counted, but travels with a piece when it is merged, so an
 *   instance keeps the overrides it recorded and a vector its geometry.
 * - Everything else is a property: one line of churn (diff.md rule 1).
 */
import {
  AUTO_LAYOUT_FIELDS,
  CORNER_FIELDS,
  PAINT_FIELDS,
  SIZE_CONSTRAINT_FIELDS,
  STROKE_FIELDS,
  TEXT_DECORATION_FIELDS,
  TEXT_SHAPING_FIELDS
} from '@open-pencil/scene-graph/fields'

import type { PropertyGroup } from './types'

/** Never recorded and never merged. */
export const NOISE_FIELDS: ReadonlySet<string> = new Set(['expanded', 'textPicture'])

/** Never listed or counted; written with the piece when it is merged. */
export const BOOKKEEPING_FIELDS: ReadonlySet<string> = new Set([
  'source',
  'instanceOverrides',
  'variableBindingScales',
  'variableAssignmentScales',
  'derivedLayout',
  'derivedTextGlyphs',
  'derivedTextHeight',
  'fillGeometry',
  'strokeGeometry',
  'textPathData',
  'textPathBox',
  'deletedFrom',
  'componentKey',
  'sourceLibraryKey',
  'publishId',
  'overrideKey',
  'sharedSymbolVersion',
  'publishedVersion',
  'librarySource',
  'libraryLayerId'
])

/** Whether a field counts as a property: neither noise nor bookkeeping. */
export function isPropertyField(key: string): boolean {
  return !NOISE_FIELDS.has(key) && !BOOKKEEPING_FIELDS.has(key)
}

/** Whether a field travels with a merged piece. */
export function isMergedField(key: string): boolean {
  return !NOISE_FIELDS.has(key)
}

const GROUPS = new Map<string, PropertyGroup>()
const setGroup = (group: PropertyGroup, keys: readonly string[]) => {
  for (const key of keys) GROUPS.set(key, group)
}
setGroup('identity', ['name', 'visible', 'locked', 'type'])
setGroup('tree', ['parent', 'order', 'page'])
setGroup('position', [
  'x',
  'y',
  'rotation',
  'flipX',
  'flipY',
  'horizontalConstraint',
  'verticalConstraint'
])
setGroup('size', ['width', 'height', ...SIZE_CONSTRAINT_FIELDS])
setGroup('layout', [
  ...AUTO_LAYOUT_FIELDS,
  'layoutPositioning',
  'layoutGrow',
  'layoutAlignSelf',
  'gridPosition',
  'itemReverseZIndex',
  'clipsContent',
  'layoutGrids',
  'guides'
])
setGroup('appearance', ['opacity', 'blendMode', ...CORNER_FIELDS, 'isMask', 'maskType'])
setGroup('fill', ['fills'])
setGroup('stroke', ['strokes', ...STROKE_FIELDS])
setGroup('effect', ['effects'])
setGroup('text', [
  ...TEXT_SHAPING_FIELDS,
  ...TEXT_DECORATION_FIELDS,
  'textAutoResize',
  'maxLines',
  'textTruncation',
  'textLanguage'
])
setGroup('component', [
  'componentId',
  'componentPropertyDefinitions',
  'componentPropertyReferences',
  'componentPropertyAssignments',
  'componentPropertyValues',
  'variantPropSpecs',
  'symbolDescription',
  'symbolLinks',
  'isExposedInstance'
])
setGroup('variable', ['boundVariables', 'variableModes'])
setGroup('style', ['fillStyleId', 'strokeStyleId', 'textStyleId', 'effectStyleId', 'gridStyleId'])
for (const key of PAINT_FIELDS) if (!GROUPS.has(key)) GROUPS.set(key, 'appearance')

export function propertyGroup(key: string): PropertyGroup {
  if (key.startsWith('value:') || key.startsWith('mode:')) return 'variable'
  return GROUPS.get(key) ?? 'other'
}

/** Plain names where splitting the field's name reads wrong. */
const LABELS: Record<string, string> = {
  fills: 'Fill',
  strokes: 'Stroke',
  effects: 'Effects',
  layoutGrids: 'Layout grid',
  x: 'X',
  y: 'Y',
  parent: 'Parent',
  order: 'Order',
  page: 'Page',
  text: 'Text',
  name: 'Name',
  visible: 'Visibility',
  opacity: 'Opacity',
  cornerRadius: 'Corner radius',
  topLeftRadius: 'Top left radius',
  topRightRadius: 'Top right radius',
  bottomRightRadius: 'Bottom right radius',
  bottomLeftRadius: 'Bottom left radius',
  independentCorners: 'Independent corners',
  strokeWeight: 'Stroke weight',
  borderTopWeight: 'Top stroke weight',
  borderRightWeight: 'Right stroke weight',
  borderBottomWeight: 'Bottom stroke weight',
  borderLeftWeight: 'Left stroke weight',
  independentStrokeWeights: 'Stroke weight per side',
  paddingTop: 'Top padding',
  paddingRight: 'Right padding',
  paddingBottom: 'Bottom padding',
  paddingLeft: 'Left padding',
  itemSpacing: 'Gap',
  counterAxisSpacing: 'Row gap',
  layoutMode: 'Auto layout',
  primaryAxisAlign: 'Alignment',
  counterAxisAlign: 'Cross alignment',
  primaryAxisSizing: 'Main axis sizing',
  counterAxisSizing: 'Cross axis sizing',
  layoutGrow: 'Fill container',
  layoutAlignSelf: 'Align self',
  layoutPositioning: 'Absolute position',
  componentId: 'Main component',
  symbolDescription: 'Description',
  symbolLinks: 'Documentation link',
  componentPropertyValues: 'Component properties',
  componentPropertyAssignments: 'Component properties',
  componentPropertyDefinitions: 'Component property definitions',
  variantPropSpecs: 'Variant properties',
  boundVariables: 'Variables',
  variableModes: 'Variable modes',
  fillStyleId: 'Fill style',
  strokeStyleId: 'Stroke style',
  textStyleId: 'Text style',
  effectStyleId: 'Effect style',
  gridStyleId: 'Grid style',
  styleRuns: 'Text styling',
  textParagraphs: 'Paragraphs',
  textAlignHorizontal: 'Text align',
  textAlignVertical: 'Vertical align',
  textAutoResize: 'Text resizing',
  fontSize: 'Font size',
  fontFamily: 'Font',
  fontWeight: 'Weight',
  lineHeight: 'Line height',
  letterSpacing: 'Letter spacing',
  clipsContent: 'Clip content',
  vectorNetwork: 'Path',
  pluginData: 'Plugin data',
  exportSettings: 'Export settings',
  keyframeTracks: 'Keyframes',
  rotation: 'Rotation',
  blendMode: 'Blend mode',
  // Variables and collections.
  type: 'Type',
  description: 'Description',
  scopes: 'Scoping',
  codeSyntax: 'Code syntax',
  hiddenFromPublishing: 'Hidden from publishing',
  defaultModeId: 'Default mode',
  unit: 'Unit',
  expressions: 'Expressions'
}

/** "cornerSmoothing" → "Corner smoothing". */
function humanize(key: string): string {
  const words = key
    .replaceAll(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replaceAll(/[_/-]+/g, ' ')
    .trim()
    .toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function fieldLabel(key: string): string {
  return LABELS[key] ?? humanize(key)
}

/** "CENTER" → "Center", "SPACE_BETWEEN" → "Space between". */
export function humanizeEnum(value: string): string {
  const words = value.replaceAll('_', ' ').toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}
