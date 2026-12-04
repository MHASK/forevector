import { describe, expect, test } from 'bun:test'

import {
  type KeyedRow,
  nextRowMatch,
  parentRowIndex,
  rowKeyAction
} from '@/components/forevector/layers/row-keys'

// A frame holding a group holding two layers, then a second top-level layer.
const LEVELS = [1, 2, 3, 3, 1]

function key(
  name: string,
  modifiers: Partial<Record<'altKey' | 'ctrlKey' | 'metaKey', boolean>> = {}
) {
  return { key: name, altKey: false, ctrlKey: false, metaKey: false, ...modifiers }
}

function row(index: number, rest: Partial<KeyedRow> = {}): KeyedRow {
  return { index, level: LEVELS[index] ?? 1, hasChildren: false, expanded: false, ...rest }
}

describe('layer row keys', () => {
  test('Enter and Space select, with or without a modifier', () => {
    expect(rowKeyAction(key('Enter'), row(0), LEVELS)).toEqual({ type: 'select' })
    expect(rowKeyAction(key(' '), row(0), LEVELS)).toEqual({ type: 'select' })
    expect(rowKeyAction(key('Enter', { metaKey: true }), row(0), LEVELS)).toEqual({
      type: 'select'
    })
  })

  test('Right opens a closed row, then goes into it', () => {
    expect(rowKeyAction(key('ArrowRight'), row(0, { hasChildren: true }), LEVELS)).toEqual({
      type: 'toggle'
    })
    const open = row(0, { hasChildren: true, expanded: true })
    expect(rowKeyAction(key('ArrowRight'), open, LEVELS)).toEqual({ type: 'focus', index: 1 })
    expect(rowKeyAction(key('ArrowRight'), row(2), LEVELS)).toEqual({ type: 'none' })
  })

  test('Left closes an open row, else goes to the row holding it', () => {
    const open = row(1, { hasChildren: true, expanded: true })
    expect(rowKeyAction(key('ArrowLeft'), open, LEVELS)).toEqual({ type: 'toggle' })
    expect(rowKeyAction(key('ArrowLeft'), row(3), LEVELS)).toEqual({ type: 'focus', index: 1 })
    expect(rowKeyAction(key('ArrowLeft'), row(4), LEVELS)).toEqual({ type: 'none' })
  })

  test('right to left, the arrows trade places', () => {
    const closed = row(0, { hasChildren: true })
    expect(rowKeyAction(key('ArrowLeft'), closed, LEVELS, 'rtl')).toEqual({ type: 'toggle' })
    expect(rowKeyAction(key('ArrowRight'), row(3), LEVELS, 'rtl')).toEqual({
      type: 'focus',
      index: 1
    })
  })

  test('Up, Down, Home and End move along the list and stop at its ends', () => {
    expect(rowKeyAction(key('ArrowDown'), row(2), LEVELS)).toEqual({ type: 'focus', index: 3 })
    expect(rowKeyAction(key('ArrowUp'), row(0), LEVELS)).toEqual({ type: 'focus', index: 0 })
    expect(rowKeyAction(key('ArrowDown'), row(4), LEVELS)).toEqual({ type: 'focus', index: 4 })
    expect(rowKeyAction(key('Home'), row(3), LEVELS)).toEqual({ type: 'focus', index: 0 })
    expect(rowKeyAction(key('PageDown'), row(1), LEVELS)).toEqual({ type: 'focus', index: 4 })
  })

  test('with Command, Control or Option the list leaves moving and typing to others', () => {
    expect(rowKeyAction(key('ArrowDown', { metaKey: true }), row(0), LEVELS)).toBeNull()
    expect(rowKeyAction(key('a', { ctrlKey: true }), row(0), LEVELS)).toBeNull()
    expect(rowKeyAction(key('Escape'), row(0), LEVELS)).toBeNull()
  })

  test('a letter searches the rows', () => {
    expect(rowKeyAction(key('b'), row(0), LEVELS)).toEqual({ type: 'search', text: 'b' })
  })

  test('a row is held by the nearest row above it one level up', () => {
    expect(parentRowIndex(LEVELS, 3)).toBe(1)
    expect(parentRowIndex(LEVELS, 1)).toBe(0)
    expect(parentRowIndex(LEVELS, 4)).toBe(-1)
  })

  test('a letter typed again steps through the rows it starts', () => {
    const names = ['Button', 'Banner', 'Card', 'Badge']
    expect(nextRowMatch(names, 'b', 0)).toBe(1)
    expect(nextRowMatch(names, 'bb', 1)).toBe(3)
    expect(nextRowMatch(names, 'ca', 0)).toBe(2)
    expect(nextRowMatch(names, 'z', 0)).toBe(-1)
  })
})
