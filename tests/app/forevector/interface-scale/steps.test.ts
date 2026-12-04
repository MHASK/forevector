import { describe, expect, test } from 'bun:test'

import {
  DEFAULT_INTERFACE_SCALE,
  INTERFACE_SCALE_STEPS,
  largerInterfaceScale,
  nearestInterfaceScale,
  smallerInterfaceScale
} from '@/app/forevector/interface-scale/steps'

describe('Interface scale steps', () => {
  test('are Figma’s, from 25% to 500%, with 100% the default', () => {
    expect([...INTERFACE_SCALE_STEPS]).toEqual([
      25, 33, 50, 66, 80, 90, 100, 110, 120, 130, 140, 150, 175, 200, 250, 300, 400, 500
    ])
    expect(DEFAULT_INTERFACE_SCALE).toBe(100)
  })

  test('Make larger goes up one step at a time and stops at the largest', () => {
    const visited: number[] = [25]
    for (let step = 0; step < INTERFACE_SCALE_STEPS.length + 2; step++) {
      visited.push(largerInterfaceScale(visited.at(-1) ?? 25))
    }
    expect(visited.slice(0, INTERFACE_SCALE_STEPS.length)).toEqual([...INTERFACE_SCALE_STEPS])
    expect(visited.slice(INTERFACE_SCALE_STEPS.length - 1)).toEqual([500, 500, 500, 500])
  })

  test('Make smaller goes down one step at a time and stops at the smallest', () => {
    const visited: number[] = [500]
    for (let step = 0; step < INTERFACE_SCALE_STEPS.length + 2; step++) {
      visited.push(smallerInterfaceScale(visited.at(-1) ?? 500))
    }
    expect(visited.slice(0, INTERFACE_SCALE_STEPS.length)).toEqual(
      [...INTERFACE_SCALE_STEPS].reverse()
    )
    expect(visited.slice(INTERFACE_SCALE_STEPS.length - 1)).toEqual([25, 25, 25, 25])
  })

  test('a scale between steps moves to the step beside it', () => {
    expect(largerInterfaceScale(125)).toBe(130)
    expect(smallerInterfaceScale(125)).toBe(120)
    expect(largerInterfaceScale(10)).toBe(25)
    expect(smallerInterfaceScale(1000)).toBe(500)
  })

  test('the nearest step stands in for an old Interface size, the larger of two as near', () => {
    expect(nearestInterfaceScale(100)).toBe(100)
    expect(nearestInterfaceScale(110)).toBe(110)
    expect(nearestInterfaceScale(125)).toBe(130)
    expect(nearestInterfaceScale(150)).toBe(150)
    expect(nearestInterfaceScale(0)).toBe(25)
    expect(nearestInterfaceScale(9000)).toBe(500)
    expect(nearestInterfaceScale(Number.NaN)).toBe(100)
  })
})
