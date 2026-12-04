import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { toRaw } from 'vue'

import {
  desktopInterfaceScale,
  formatInterfaceScale,
  makeInterfaceLarger,
  makeInterfaceSmaller,
  resetInterfaceScale,
  setDesktopInterfaceScale
} from '@/app/forevector/interface-scale/state'
import {
  appPreferences,
  DEFAULT_APP_PREFERENCES,
  parseAppPreferences
} from '@/app/settings/preferences/store'

let previous: typeof appPreferences.value

beforeEach(() => {
  previous = structuredClone(toRaw(appPreferences.value))
  appPreferences.value = parseAppPreferences(null)
})

afterEach(() => {
  appPreferences.value = previous
})

/** The preferences as the next launch reads them back from storage. */
function reloaded() {
  return parseAppPreferences(structuredClone(toRaw(appPreferences.value)))
}

describe('Interface scale', () => {
  test('starts at 100% with nothing picked', () => {
    expect(DEFAULT_APP_PREFERENCES.appearance.desktopInterfaceScale).toBeNull()
    expect(desktopInterfaceScale.value).toBe(100)
  })

  test('steps up and down from the scale it has, and resets to 100%', () => {
    makeInterfaceLarger()
    expect(desktopInterfaceScale.value).toBe(110)
    makeInterfaceLarger()
    expect(desktopInterfaceScale.value).toBe(120)
    makeInterfaceSmaller()
    makeInterfaceSmaller()
    makeInterfaceSmaller()
    expect(desktopInterfaceScale.value).toBe(90)
    resetInterfaceScale()
    expect(desktopInterfaceScale.value).toBe(100)
    expect(appPreferences.value.appearance.desktopInterfaceScale).toBe(100)
  })

  test('keeps the scale with the preferences, so the next launch opens at it', () => {
    setDesktopInterfaceScale(175)
    expect(reloaded().appearance.desktopInterfaceScale).toBe(175)
    for (let step = 0; step < 10; step++) makeInterfaceLarger()
    expect(reloaded().appearance.desktopInterfaceScale).toBe(500)
    for (let step = 0; step < 30; step++) makeInterfaceSmaller()
    expect(reloaded().appearance.desktopInterfaceScale).toBe(25)
  })

  test('reads back only a scale it offers, keeping the other appearance choices', () => {
    for (const desktopInterfaceScale of [undefined, null, '150', 0, 125, 600, Number.NaN]) {
      const preferences = parseAppPreferences({
        appearance: { desktopInterfaceScale, animations: 'off' }
      })
      expect(preferences.appearance.desktopInterfaceScale).toBeNull()
      expect(preferences.appearance.animations).toBe('off')
    }
    for (const desktopInterfaceScale of [25, 33, 66, 100, 175, 500] as const) {
      expect(
        parseAppPreferences({ appearance: { desktopInterfaceScale } }).appearance
          .desktopInterfaceScale
      ).toBe(desktopInterfaceScale)
    }
  })

  test('takes the step nearest the Interface size picked before, until one is picked', () => {
    appPreferences.value = parseAppPreferences({ appearance: { interfaceScale: 125 } })
    expect(desktopInterfaceScale.value).toBe(130)
    appPreferences.value = parseAppPreferences({ appearance: { interfaceScale: 150 } })
    expect(desktopInterfaceScale.value).toBe(150)
    makeInterfaceSmaller()
    expect(desktopInterfaceScale.value).toBe(140)
    expect(appPreferences.value.appearance.interfaceScale).toBe(150)
  })

  test('shows a scale as the locale writes a percentage', () => {
    expect(formatInterfaceScale(110, 'en')).toBe('110%')
    expect(formatInterfaceScale(33, 'en')).toBe('33%')
    expect(formatInterfaceScale(110, 'fr')).toMatch(/^110\s%$/u)
  })
})
