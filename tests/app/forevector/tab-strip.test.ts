import { describe, expect, test } from 'bun:test'

import {
  TAB_CLOSE_MIN_WIDTH_PX,
  TAB_ICON_MIN_WIDTH_PX,
  tabsFitAt
} from '@/app/forevector/tab-strip'

describe('tab strip', () => {
  test('tabs keep their icons while each could be 100 wide beside the reserved 100', () => {
    expect(tabsFitAt(TAB_ICON_MIN_WIDTH_PX, 13, 1440)).toBe(true)
    expect(tabsFitAt(TAB_ICON_MIN_WIDTH_PX, 14, 1440)).toBe(false)
  })

  test('inactive tabs offer their close button down to 80 wide', () => {
    expect(tabsFitAt(TAB_CLOSE_MIN_WIDTH_PX, 16, 1440)).toBe(true)
    expect(tabsFitAt(TAB_CLOSE_MIN_WIDTH_PX, 17, 1440)).toBe(false)
  })

  test('the boundary itself no longer fits', () => {
    expect(tabsFitAt(100, 10, 1100)).toBe(false)
  })
})
