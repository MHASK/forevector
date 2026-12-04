import { describe, expect, test } from 'bun:test'

import { matchesSettingsSearch } from '@/app/forevector/settings/search'

describe('the Settings search', () => {
  const general = ['General', 'language, theme, appearance, dark, light']

  test('matches everything while empty', () => {
    expect(matchesSettingsSearch('', general)).toBe(true)
    expect(matchesSettingsSearch('   ', general)).toBe(true)
  })

  test('finds a page by its name or by what it holds, in any case', () => {
    expect(matchesSettingsSearch('gen', general)).toBe(true)
    expect(matchesSettingsSearch('DARK', general)).toBe(true)
    expect(matchesSettingsSearch('fonts', general)).toBe(false)
  })

  test('needs every word typed', () => {
    expect(matchesSettingsSearch('dark theme', general)).toBe(true)
    expect(matchesSettingsSearch('dark fonts', general)).toBe(false)
  })

  test('ignores accents', () => {
    expect(matchesSettingsSearch('reglages', ['Réglages', ''])).toBe(true)
    expect(matchesSettingsSearch('Réglages', ['reglages', ''])).toBe(true)
  })
})
