import { count, params } from '@nanostores/i18n'

/**
 * Forevector: an export setting's options (its suffix and SVG's), and Export (the file menu's
 * dialog that exports every layer with export settings at once).
 */
export const exportPanelMessageDefaults = {
  /** The export row's button that opens its options. */
  exportSettings: 'Export settings',
  /** Added to the file name, in place of the scale: "@2x", "-dark". */
  suffix: 'Suffix',
  suffixPlaceholder: 'None',
  outlineText: 'Outline text',
  includeId: 'Include id attribute',
  simplifyStroke: 'Simplify stroke',
  includeBounds: 'Include bounding box',

  // Export dialog
  dialogTitle: 'Export',
  dialogDescription: 'Layers with export settings, across every page.',
  selectAll: 'Select all',
  /** The list's name for screen readers. */
  layers: 'Layers to export',
  noLayers: 'Nothing is set to export',
  noLayersHint: 'Add an export to a layer in the Design panel and it shows here.',
  /** How many files the ticked layers make: "12 files". */
  fileCount: count({ one: '{count} file', many: '{count} files' }),
  /** The dialog's main button: "Export 12 files". */
  exportFiles: count({ one: 'Export {count} file', many: 'Export {count} files' }),
  exporting: 'Exporting…',
  exportFailed: params('The export did not finish. {message}')
} as const
