import { describe, expect, test } from 'bun:test'

import { monogram } from '@/app/forevector/work/monogram'

describe('a monogram', () => {
  test('is a person’s first and last initials', () => {
    expect(monogram('Ada Byron Lovelace')).toBe('AL')
  })

  test('is the first two letters of a one-word name', () => {
    expect(monogram('grace')).toBe('GR')
  })

  test('reads an email by the part before its host', () => {
    expect(monogram('mo@example.com')).toBe('MO')
    expect(monogram('ada.lovelace')).toBe('AL')
  })

  test('never shows half an emoji', () => {
    expect(monogram('🎯 Launch week')).toBe('LW')
  })

  test('says it does not know who, rather than stand empty', () => {
    expect(monogram('')).toBe('?')
    expect(monogram(null)).toBe('?')
  })
})
