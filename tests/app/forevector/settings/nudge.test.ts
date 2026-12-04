import 'fake-indexeddb/auto'
import { describe, expect, test } from 'bun:test'

import { DEFAULT_APP_PREFERENCES, parseAppPreferences } from '@/app/settings/preferences/store'

describe('Nudge amount preferences', () => {
  test('default to 1 and 10, as in Figma', () => {
    expect(DEFAULT_APP_PREFERENCES.editing.nudge).toEqual({ small: 1, big: 10 })
    expect(parseAppPreferences({}).editing.nudge).toEqual({ small: 1, big: 10 })
    // Preferences stored before nudge amounts existed keep their snapping and gain the defaults.
    const old = parseAppPreferences({ editing: { snapping: { geometry: false } } })
    expect(old.editing.snapping.geometry).toBe(false)
    expect(old.editing.nudge).toEqual({ small: 1, big: 10 })
  })

  test('keep positive amounts and drop the rest one by one', () => {
    expect(
      parseAppPreferences({ editing: { nudge: { small: 0.5, big: 8 } } }).editing.nudge
    ).toEqual({ small: 0.5, big: 8 })
    for (const bad of [0, -1, '5', null, Number.NaN, Infinity, 20000]) {
      expect(
        parseAppPreferences({ editing: { nudge: { small: bad, big: 20 } } }).editing.nudge
      ).toEqual({ small: 1, big: 20 })
    }
  })
})
