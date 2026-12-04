import { describe, expect, test } from 'bun:test'

import { mainValuesIn, mainValueText } from '@/app/forevector/versions/board/main-values'
import type { PropertyChange } from '@/app/forevector/versions/engine/types'

function change(overrides: Partial<PropertyChange> = {}): PropertyChange {
  return {
    key: 'fills',
    group: 'fill',
    label: 'Fill',
    base: undefined,
    main: undefined,
    branch: undefined,
    before: 'Neutral/900',
    after: 'Sand/500',
    mainText: null,
    sentence: 'Fill Neutral/900 → Sand/500',
    mainChanged: false,
    conflict: false,
    nudge: false,
    ...overrides
  }
}

describe('main’s value on hover', () => {
  test('is the base’s value until main changed it too', () => {
    expect(mainValueText(change())).toBe('Neutral/900')
    expect(mainValueText(change({ mainChanged: true, mainText: 'Neutral/800' }))).toBe(
      'Neutral/800'
    )
    expect(mainValueText(change({ before: null }))).toBeNull()
  })

  test('lists a layer’s changes in the hovered section’s groups, nudges left out', () => {
    const changed = new Map([
      [
        '1:2',
        [
          change(),
          change({ key: 'cornerRadius', group: 'appearance', label: 'Corner radius', before: '8' }),
          change({ key: 'x', group: 'position', label: 'X', before: '120', nudge: true })
        ]
      ]
    ])
    expect(mainValuesIn(changed, '1:2', ['fill'])).toEqual([
      { label: 'Fill', value: 'Neutral/900' }
    ])
    expect(mainValuesIn(changed, '1:2', ['appearance'])).toEqual([
      { label: 'Corner radius', value: '8' }
    ])
    expect(mainValuesIn(changed, '1:2', ['position'])).toEqual([])
    expect(mainValuesIn(changed, '9:9', ['fill'])).toEqual([])
  })
})
