import type { PrototypeDevice, SceneNode } from '@open-pencil/scene-graph'
import type { Color, Vector } from '@open-pencil/scene-graph/primitives'

import { FRAME_PRESET_CATEGORIES, type FramePresetCategory } from '@/app/editor/frame-presets'

/**
 * Forevector: the device a prototype plays in. Its presets are the frame tool's phone, tablet and
 * desktop sizes; a file keeps one as a custom size named by the preset's ID, so a file from
 * elsewhere keeps its own preset as it was. The player draws a device as a plain outline.
 */

export const DEVICE_CATEGORIES: readonly FramePresetCategory[] = FRAME_PRESET_CATEGORIES.filter(
  (category) => category.id === 'phone' || category.id === 'tablet' || category.id === 'desktop'
)

/** The colour around the device when a page sets none: the canvas's dark ground. */
export const DEFAULT_PROTOTYPE_BACKGROUND: Color = { r: 0.118, g: 0.118, b: 0.118, a: 1 }

function presetById(id: string) {
  for (const category of DEVICE_CATEGORIES)
    for (const preset of category.presets) if (preset.id === id) return { category, preset }
  return null
}

/** The device menu's value for a device: none, presentation, custom, or `preset:<id>`. */
export function deviceChoice(device: PrototypeDevice | null): string {
  if (!device || device.type === 'NONE') return 'NONE'
  if (device.type === 'PRESENTATION') return 'PRESENTATION'
  const preset = presetById(device.presetIdentifier)
  if (preset && preset.preset.width === device.size.x && preset.preset.height === device.size.y)
    return `preset:${preset.preset.id}`
  return 'CUSTOM'
}

/** The device a menu value picks, keeping the current one's turn. */
export function deviceFor(choice: string, current: PrototypeDevice | null): PrototypeDevice | null {
  const rotation = current?.rotation ?? 'NONE'
  if (choice === 'NONE') return null
  if (choice === 'PRESENTATION')
    return { type: 'PRESENTATION', size: { x: 0, y: 0 }, presetIdentifier: '', rotation: 'NONE' }
  if (choice === 'CUSTOM') {
    const size = current && current.size.x > 0 ? current.size : { x: 390, y: 844 }
    return { type: 'CUSTOM', size: { ...size }, presetIdentifier: '', rotation }
  }
  const found = presetById(choice.replace(/^preset:/, ''))
  if (!found) return current
  return {
    type: 'CUSTOM',
    size: { x: found.preset.width, y: found.preset.height },
    presetIdentifier: found.preset.id,
    rotation
  }
}

/** The outline a device is drawn with: a phone's, a tablet's, a desktop's, or none. */
export type DeviceOutline = 'phone' | 'tablet' | 'desktop' | 'none'

export function deviceOutline(device: PrototypeDevice | null): DeviceOutline {
  if (!device || device.type === 'NONE' || device.type === 'PRESENTATION') return 'none'
  const preset = presetById(device.presetIdentifier)
  if (preset) return preset.category.id as DeviceOutline
  const shortSide = Math.min(device.size.x, device.size.y)
  if (shortSide < 600) return 'phone'
  return shortSide < 1100 ? 'tablet' : 'desktop'
}

/**
 * The screen a frame plays in: the device's, turned if it is, or the frame's own size with no
 * device or a presentation's.
 */
export function screenSize(device: PrototypeDevice | null, frame: SceneNode): Vector {
  if (!device || device.type === 'NONE' || device.type === 'PRESENTATION' || device.size.x <= 0)
    return { x: frame.width, y: frame.height }
  return device.rotation === 'CCW_90'
    ? { x: device.size.y, y: device.size.x }
    : { x: device.size.x, y: device.size.y }
}
