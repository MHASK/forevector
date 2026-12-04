import { count, params } from '@nanostores/i18n'

/**
 * Forevector: Dev Mode's Inspect tab, which reads the selection out for building it: its box,
 * layout, type, colours, effects, CSS and assets, every value copied on a click.
 */
export const inspectPanelMessageDefaults = {
  /** Dev Mode's second tab, the editable code beside Inspect. */
  codeTab: 'Code',
  noSelection: 'Select a layer to inspect it',
  noSelectionHint: 'Its size, spacing, type, colors and CSS show here.',
  /** The header's name for a multi-selection: "3 layers". */
  layerCount: count({ one: '{count} layer', many: '{count} layers' }),
  /** The header's button for the units values are written in. */
  codeSettings: 'Code settings',
  units: 'Units',
  unitPixels: 'Pixels',
  unitRem: 'Rem',
  /** How many pixels one rem stands for. */
  remBase: 'Rem base',

  // Sections
  layout: 'Layout',
  typography: 'Typography',
  colors: 'Colors',
  effects: 'Effects',
  css: 'CSS',
  assets: 'Assets',

  // The box model: the layer's distance to its parent, its border, its padding and its size
  boxModel: 'Box model',
  boxParent: 'Parent',
  boxBorder: 'Border',
  boxPadding: 'Padding',

  // Rows
  width: 'Width',
  height: 'Height',
  rotation: 'Rotation',
  opacity: 'Opacity',
  radius: 'Radius',
  flow: 'Flow',
  gap: 'Gap',
  rowGap: 'Row gap',
  padding: 'Padding',
  justify: 'Justify',
  alignItems: 'Align items',
  overflow: 'Overflow',
  font: 'Font',
  style: 'Style',
  fontSize: 'Size',
  fontWeight: 'Weight',
  lineHeight: 'Line height',
  letterSpacing: 'Letter spacing',
  paragraphSpacing: 'Paragraph spacing',
  textAlign: 'Text align',
  decoration: 'Decoration',
  textCase: 'Case',
  textStyle: 'Text style',
  effectStyle: 'Effect style',

  // Words a value can be
  auto: 'Auto',
  horizontal: 'Horizontal',
  vertical: 'Vertical',
  grid: 'Grid',
  wrap: 'Wrap',
  clip: 'Clip content',
  fixed: 'Fixed',
  hug: 'Hug',
  fill: 'Fill',
  dropShadow: 'Drop shadow',
  innerShadow: 'Inner shadow',
  layerBlur: 'Layer blur',
  backgroundBlur: 'Background blur',
  /** A paint that is not a flat colour, by its kind. */
  gradient: 'Gradient',
  image: 'Image',

  /** A value's button, for screen readers: "Copy 24px". */
  copyValue: params('Copy {value}'),
  copyCSS: 'Copy CSS',
  noCSS: 'This layer has no CSS of its own',
  /** How many more colours the list leaves out: "and 12 more". */
  moreColors: count({ one: 'and {count} more', many: 'and {count} more' }),

  // Assets
  noAssets: 'No assets here',
  noAssetsHint: 'Layers with export settings and image fills show here.',
  downloadAsset: params('Download {name}'),
  downloadAll: 'Download all',
  /** What an image asset downloads: the file it was placed from. */
  originalImage: 'Original image'
} as const
