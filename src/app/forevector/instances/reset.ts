/**
 * Forevector: the names of Figma's Reset menu entries ("Reset fill", "Reset all changes"), and
 * which property a Design panel section edits, so right-clicking an overridden section offers
 * its reset.
 */
import type { OverrideProperty } from '@open-pencil/core'
import type { messageDefaults } from '@open-pencil/vue/i18n'

type InstanceMessages = (typeof messageDefaults)['panels/instances']
type PanelMessages = Record<keyof (typeof messageDefaults)['panels'], unknown>

export const RESET_LABELS = {
  instance: 'resetInstance',
  name: 'resetName',
  text: 'resetText',
  visibility: 'resetVisibility',
  lock: 'resetLock',
  layout: 'resetLayout',
  appearance: 'resetAppearance',
  typography: 'resetTypography',
  fill: 'resetFill',
  stroke: 'resetStroke',
  effects: 'resetEffects',
  layoutGuide: 'resetLayoutGuide'
} as const satisfies Record<OverrideProperty, keyof InstanceMessages>

/** The sections of the Design panel, by their message, and the property each one edits. */
const SECTION_PROPERTIES = [
  ['fill', 'fill'],
  ['stroke', 'stroke'],
  ['effects', 'effects'],
  ['appearance', 'appearance'],
  ['typography', 'typography'],
  ['layout', 'layout'],
  ['autoLayout', 'layout'],
  ['position', 'layout'],
  ['constraints', 'layout'],
  ['layoutGrids', 'layoutGuide']
] as const satisfies readonly (readonly [keyof PanelMessages, OverrideProperty])[]

/** The property a section of the Design panel edits, found by its label; null for others. */
export function sectionOverrideProperty(
  label: string,
  panels: Readonly<Record<string, unknown>>
): OverrideProperty | null {
  return SECTION_PROPERTIES.find(([key]) => panels[key] === label)?.[1] ?? null
}
