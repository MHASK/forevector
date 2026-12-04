import { describe, expect, test } from 'bun:test'

import { pointerShape } from '#core/canvas/presence/pointer'
import {
  DEFAULT_PRESENCE_STYLE,
  PRESENCE_STYLES,
  presenceStyle,
  setPresenceStyle,
  type PresenceStyleName
} from '#core/canvas/presence/style'

const NAMES = Object.keys(PRESENCE_STYLES) as PresenceStyleName[]

describe('presence pointers', () => {
  test.each(NAMES)('%s points with its tip at the cursor', (name) => {
    const style = PRESENCE_STYLES[name]
    for (const agent of [false, true]) {
      const shape = pointerShape(style.pointer.form, agent, style)
      const first = shape.fill?.[0] ?? shape.strokes[0]?.[0]
      expect(first).toEqual({ op: 'move', x: 0, y: 0 })
      expect(shape.bounds.x).toBe(0)
      expect(shape.bounds.y).toBe(0)
    }
  })

  test.each(NAMES)('%s hangs its label clear of the pointer', (name) => {
    const style = PRESENCE_STYLES[name]
    const { bounds } = pointerShape(style.pointer.form, false, style)
    if (style.label.joined) {
      // A joined label grows out of the drop, so it starts at the tip's own corner.
      expect(style.label.offset.x).toBeGreaterThanOrEqual(0)
      expect(style.label.offset.y).toBeGreaterThanOrEqual(0)
      return
    }
    // Below or to the right of the pointer, give or take where a hairline meets its corner.
    const clearBelow = style.label.offset.y >= bounds.height - 1.5
    const clearRight = style.label.offset.x >= bounds.width - 1.5
    expect(clearBelow || clearRight).toBe(true)
  })

  test('the default style is one line to switch', () => {
    expect(presenceStyle().name).toBe(DEFAULT_PRESENCE_STYLE)
    setPresenceStyle('hairline')
    expect(presenceStyle().name).toBe('hairline')
    setPresenceStyle(null)
    expect(presenceStyle().name).toBe(DEFAULT_PRESENCE_STYLE)
  })
})
