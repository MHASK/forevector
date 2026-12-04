import { expect, test } from 'bun:test'

import { OVERRIDE_PROPERTIES } from '@open-pencil/core'
import { messageDefaults } from '@open-pencil/vue/i18n'

import { RESET_LABELS, sectionOverrideProperty } from '@/app/forevector/instances/reset'

test('names a reset for every override property', () => {
  const messages: Record<string, unknown> = messageDefaults['panels/instances']
  for (const property of OVERRIDE_PROPERTIES) {
    expect(typeof messages[RESET_LABELS[property]]).toBe('string')
  }
})

test("finds the property a Design panel section edits by the section's label", () => {
  const panels = messageDefaults.panels
  expect(sectionOverrideProperty(panels.fill, panels)).toBe('fill')
  expect(sectionOverrideProperty(panels.autoLayout, panels)).toBe('layout')
  expect(sectionOverrideProperty(panels.layoutGrids, panels)).toBe('layoutGuide')
  expect(sectionOverrideProperty(panels.export, panels)).toBeNull()
})
