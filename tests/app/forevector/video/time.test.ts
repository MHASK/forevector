import { describe, expect, test } from 'bun:test'

import { clockTime, parseClockTime } from '@/app/forevector/video/time'

describe('video clock time', () => {
  test('shows minutes and whole seconds', () => {
    expect(clockTime(0)).toBe('0:00')
    expect(clockTime(9.9)).toBe('0:09')
    expect(clockTime(75)).toBe('1:15')
    expect(clockTime(Number.NaN)).toBe('0:00')
  })

  test('reads m:ss and plain seconds, and nothing else', () => {
    expect(parseClockTime('1:15')).toBe(75)
    expect(parseClockTime(' 0:02.5 ')).toBe(2.5)
    expect(parseClockTime('12')).toBe(12)
    expect(parseClockTime('1:2:3')).toBeNull()
    expect(parseClockTime('soon')).toBeNull()
  })
})
