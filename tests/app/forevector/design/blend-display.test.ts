import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import {
  offersPassThrough,
  passesThrough,
  shownBlendMode,
  shownSelectionBlendMode
} from '@/app/forevector/design/blend-display'

describe('blend mode display', () => {
  test('every new layer is stored as Pass through, as Figma stores it', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0].id
    for (const type of ['RECTANGLE', 'ELLIPSE', 'TEXT', 'FRAME', 'GROUP'] as const) {
      expect(graph.createNode(type, page).blendMode).toBe('PASS_THROUGH')
    }
  })

  test('a shape or text shows its stored Pass through as Normal', () => {
    expect(shownBlendMode({ type: 'RECTANGLE', blendMode: 'PASS_THROUGH' })).toBe('NORMAL')
    expect(shownBlendMode({ type: 'TEXT', blendMode: 'PASS_THROUGH' })).toBe('NORMAL')
    expect(shownBlendMode({ type: 'VECTOR', blendMode: 'PASS_THROUGH' })).toBe('NORMAL')
  })

  test('frames, groups, components, instances and booleans keep Pass through', () => {
    for (const type of ['FRAME', 'GROUP', 'COMPONENT', 'INSTANCE', 'BOOLEAN_OPERATION'] as const) {
      expect(passesThrough(type)).toBe(true)
      expect(shownBlendMode({ type, blendMode: 'PASS_THROUGH' })).toBe('PASS_THROUGH')
    }
  })

  test('any other mode shows as stored', () => {
    expect(shownBlendMode({ type: 'RECTANGLE', blendMode: 'MULTIPLY' })).toBe('MULTIPLY')
    expect(shownBlendMode({ type: 'FRAME', blendMode: 'NORMAL' })).toBe('NORMAL')
  })

  test('a selection shows one mode, or null when its layers show different ones', () => {
    const rect = { type: 'RECTANGLE', blendMode: 'PASS_THROUGH' } as const
    const text = { type: 'TEXT', blendMode: 'NORMAL' } as const
    const frame = { type: 'FRAME', blendMode: 'PASS_THROUGH' } as const
    expect(shownSelectionBlendMode([rect, text])).toBe('NORMAL')
    expect(shownSelectionBlendMode([rect, frame])).toBeNull()
    expect(shownSelectionBlendMode([])).toBeNull()
  })

  test('Pass through is offered only when every layer holds others', () => {
    expect(offersPassThrough([{ type: 'FRAME', blendMode: 'PASS_THROUGH' }])).toBe(true)
    expect(
      offersPassThrough([
        { type: 'FRAME', blendMode: 'PASS_THROUGH' },
        { type: 'RECTANGLE', blendMode: 'PASS_THROUGH' }
      ])
    ).toBe(false)
    expect(offersPassThrough([])).toBe(false)
  })
})
