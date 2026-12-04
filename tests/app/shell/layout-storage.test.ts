import { describe, expect, test } from 'bun:test'

import {
  HOME_SIDEBAR_REM,
  parseHomeSidebarWidth,
  remToRowPercent,
  rowPercentToRem
} from '@/app/shell/layout-storage'
import { rootFontSize } from '@/app/shell/root-font-size'

describe('Home sidebar width', () => {
  test('reads a stored width within the bounds', () => {
    expect(parseHomeSidebarWidth('20')).toBe(20)
    expect(parseHomeSidebarWidth('3')).toBe(HOME_SIDEBAR_REM.min)
    expect(parseHomeSidebarWidth('99')).toBe(HOME_SIDEBAR_REM.max)
  })

  test('falls back to the first width for anything unreadable', () => {
    expect(parseHomeSidebarWidth(null)).toBe(HOME_SIDEBAR_REM.initial)
    expect(parseHomeSidebarWidth('')).toBe(HOME_SIDEBAR_REM.initial)
    expect(parseHomeSidebarWidth('{"width":20}')).toBe(HOME_SIDEBAR_REM.initial)
    expect(parseHomeSidebarWidth('"wide"')).toBe(HOME_SIDEBAR_REM.initial)
  })

  test('opens at its narrowest, and can grow', () => {
    expect(HOME_SIDEBAR_REM.initial).toBeGreaterThanOrEqual(HOME_SIDEBAR_REM.min)
    expect(HOME_SIDEBAR_REM.max).toBeGreaterThan(HOME_SIDEBAR_REM.initial)
  })

  test('turns rem into percent of the row and back', () => {
    const row = 1440
    const percent = remToRowPercent(20, row)
    expect(percent).toBeCloseTo(((20 * rootFontSize.value) / row) * 100, 6)
    expect(rowPercentToRem(percent, row)).toBeCloseTo(20, 3)
  })

  test('uses the nominal window while the row is unmeasured', () => {
    expect(remToRowPercent(20, 0)).toBeGreaterThan(0)
    expect(remToRowPercent(20, 0)).toBeLessThan(100)
    expect(remToRowPercent(1000, 0)).toBe(100)
  })
})
