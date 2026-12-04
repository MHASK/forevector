import { describe, expect, test } from 'bun:test'

import { detectPlatform } from '@tanstack/hotkeys'

import {
  movedInGroup,
  movedTokenOrder,
  tokenMoveChanges,
  tokenMoveForKey
} from '@/app/forevector/variables/move'

const group = (...ids: string[]) => ({ rows: ids.map((id) => ({ variable: { id } })) })

describe('token Move up, down, first and last', () => {
  test('one token moves a row, or to its group’s end', () => {
    const ids = ['a', 'b', 'c', 'd']
    expect(movedInGroup(ids, new Set(['c']), 'up')).toEqual(['a', 'c', 'b', 'd'])
    expect(movedInGroup(ids, new Set(['b']), 'down')).toEqual(['a', 'c', 'b', 'd'])
    expect(movedInGroup(ids, new Set(['c']), 'first')).toEqual(['c', 'a', 'b', 'd'])
    expect(movedInGroup(ids, new Set(['b']), 'last')).toEqual(['a', 'c', 'd', 'b'])
  })

  test('several move as a block and stop at the edge', () => {
    const ids = ['a', 'b', 'c', 'd']
    expect(movedInGroup(ids, new Set(['b', 'c']), 'up')).toEqual(['b', 'c', 'a', 'd'])
    expect(movedInGroup(ids, new Set(['a', 'c']), 'up')).toEqual(['a', 'c', 'b', 'd'])
    expect(movedInGroup(ids, new Set(['b', 'd']), 'down')).toEqual(['a', 'c', 'b', 'd'])
    expect(movedInGroup(ids, new Set(['d', 'b']), 'first')).toEqual(['b', 'd', 'a', 'c'])
  })

  test('a token stays in its group, and moving to where it is changes nothing', () => {
    const groups = [group('a/1', 'a/2'), group('b/1', 'b/2')]
    expect(tokenMoveChanges(groups, ['b/1'], 'up')).toBe(false)
    expect(tokenMoveChanges(groups, ['b/1'], 'first')).toBe(false)
    expect(tokenMoveChanges(groups, ['a/2'], 'down')).toBe(false)
    expect(tokenMoveChanges(groups, ['b/1'], 'down')).toBe(true)
    expect(movedTokenOrder(['a/1', 'a/2', 'b/1', 'b/2'], groups, ['a/2'], 'last')).toBeNull()
  })

  test('hidden tokens keep their places in the collection', () => {
    const order = ['a', 'hidden', 'b', 'c']
    expect(movedTokenOrder(order, [group('a', 'b', 'c')], ['c'], 'first')).toEqual([
      'c',
      'hidden',
      'a',
      'b'
    ])
  })

  test('the reference’s keys: ⌘[ and ⌘] a row, [ and ] to the end', () => {
    const mac = detectPlatform() === 'mac'
    const key = (key: string, mod = false) =>
      tokenMoveForKey({
        key,
        code: key === '[' ? 'BracketLeft' : 'BracketRight',
        metaKey: mod && mac,
        ctrlKey: mod && !mac,
        altKey: false,
        shiftKey: false
      } as KeyboardEvent)
    expect(key('[')).toBe('first')
    expect(key(']')).toBe('last')
    expect(key('[', true)).toBe('up')
    expect(key(']', true)).toBe('down')
  })
})
