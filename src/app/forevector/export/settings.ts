/**
 * A layer's export settings as Figma's Export section takes them: a scale (`2x`) or a fixed size
 * (`512w`, `64h`) in one field, a suffix that names the file, and SVG's options. Turns a setting
 * into what the export pipeline renders.
 */
import type { ExportSetting, ExportSize, SceneNode } from '@open-pencil/scene-graph'
import { EXPORT_OPTION_DEFAULTS, type ExportFormatId } from '@open-pencil/scene-graph/export-format'
import { clampExportScale } from '@open-pencil/scene-graph/export-scale'
import { EXPORT_FORMAT_OPTIONS } from '@open-pencil/vue/document/export'

import type { ExportOptions } from '@/app/document/export/types'

/** What the scale field holds: a multiplier, or a width or height in pixels. */
export type ExportScaleEntry = { scale: number } | { size: ExportSize }

const SCALE_ENTRY = /^\s*(\d*\.?\d+)\s*([xwh])?\s*$/i

/** `2`, `2x`, `0.5x`, `512w` or `64h` as a scale or a size; null for anything else. */
export function parseExportScale(text: string): ExportScaleEntry | null {
  const match = SCALE_ENTRY.exec(text)
  if (!match) return null
  const value = Number(match[1])
  if (!(value > 0) || !Number.isFinite(value)) return null
  const unit = match[2]?.toLowerCase()
  if (unit === 'w') return { size: { type: 'WIDTH', value } }
  if (unit === 'h') return { size: { type: 'HEIGHT', value } }
  return { scale: value }
}

/** A format's short label, as the Export section's format menu names it: PNG, SVG, draw.io. */
export function exportFormatLabel(format: ExportFormatId): string {
  return EXPORT_FORMAT_OPTIONS.find((option) => option.value === format)?.label ?? format
}

/** A setting as a list names it: `2x PNG`, `512w PNG`, `SVG`. */
export function exportSettingLabel(setting: ExportSetting): string {
  const format = exportFormatLabel(setting.format)
  if (setting.size) return `${exportScaleText(setting)} ${format}`
  return setting.format === 'svg' || setting.format === 'pdf' || setting.scale === 1
    ? format
    : `${setting.scale}x ${format}`
}

/** The scale field's text for a setting: `2x`, or `512w` for a fixed width. */
export function exportScaleText(setting: Pick<ExportSetting, 'scale' | 'size'>): string {
  if (setting.size) return `${setting.size.value}${setting.size.type === 'WIDTH' ? 'w' : 'h'}`
  return `${setting.scale}x`
}

/** The multiplier a setting renders `node` at: its scale, or what makes it its fixed size. */
export function exportSettingScale(setting: ExportSetting, node?: SceneNode): number {
  if (!setting.size || !node) return setting.scale
  const side = setting.size.type === 'WIDTH' ? node.width : node.height
  return side > 0 ? clampExportScale(setting.size.value / side) : setting.scale
}

/** A setting's SVG options with Figma's defaults for what it leaves out. */
export function svgExportOptions(setting: ExportSetting): NonNullable<ExportOptions['svg']> {
  return {
    layerIds: setting.svgIdAttribute ?? EXPORT_OPTION_DEFAULTS.svgIdAttribute,
    outlineText: setting.svgOutlineText ?? EXPORT_OPTION_DEFAULTS.svgOutlineText,
    simplifyStroke: setting.svgSimplifyStroke ?? EXPORT_OPTION_DEFAULTS.svgSimplifyStroke,
    useAbsoluteBounds: setting.useAbsoluteBounds ?? EXPORT_OPTION_DEFAULTS.useAbsoluteBounds
  }
}

/** What exporting `node` (or a page, without one) by `setting` renders and names the file. */
export function exportSettingOptions(setting: ExportSetting, node?: SceneNode): ExportOptions {
  const options: ExportOptions = { scale: exportSettingScale(setting, node) }
  if (setting.suffix) options.suffix = setting.suffix
  if (setting.format === 'svg') options.svg = svgExportOptions(setting)
  return options
}

/** The options a setting can change besides its scale, size and format. */
export type ExportSettingOptionPatch = Partial<Omit<ExportSetting, 'scale' | 'format' | 'size'>>
