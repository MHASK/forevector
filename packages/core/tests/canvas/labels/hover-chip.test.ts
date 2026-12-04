import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { fitText, hoverChipName } from '#core/canvas/labels/hover-chip'
import { tabularRuns } from '#core/canvas/labels/pill'

function scene() {
  const graph = new SceneGraph()
  const page = expectDefined(graph.getPages()[0], 'page')
  const frame = graph.createNode('FRAME', page.id, { name: 'Card', width: 200, height: 200 })
  return { graph, page, frame }
}

describe('hoverChipName', () => {
  test('a named layer inside a frame shows its name', () => {
    const { graph, frame } = scene()
    const box = graph.createNode('RECTANGLE', frame.id, { name: 'Avatar' })
    expect(hoverChipName(box, 'FRAME')).toBe('Avatar')
  })

  test('a default name shows no chip', () => {
    const { graph, frame } = scene()
    const box = graph.createNode('RECTANGLE', frame.id, { name: 'Rectangle 3' })
    expect(hoverChipName(box, 'FRAME')).toBeNull()
  })

  test('a top-level frame has its title, so no chip; a nested named frame has one', () => {
    const { graph, frame } = scene()
    expect(hoverChipName(frame, 'CANVAS')).toBeNull()
    const inner = graph.createNode('FRAME', frame.id, { name: 'Header' })
    expect(hoverChipName(inner, 'FRAME')).toBe('Header')
  })

  test('an instance always shows its name; a top-level component has its label', () => {
    const { graph, page, frame } = scene()
    const component = graph.createNode('COMPONENT', page.id, { name: 'Button' })
    expect(hoverChipName(component, 'CANVAS')).toBeNull()
    const nested = graph.createNode('COMPONENT', frame.id, { name: 'Icon' })
    expect(hoverChipName(nested, 'FRAME')).toBe('Icon')
    const instance = graph.createNode('INSTANCE', frame.id, { name: 'Button' })
    expect(hoverChipName(instance, 'FRAME')).toBe('Button')
  })

  test('a text layer named after its text shows none until renamed', () => {
    const { graph, frame } = scene()
    const text = graph.createNode('TEXT', frame.id, { name: 'Hello', autoRename: true })
    expect(hoverChipName(text, 'FRAME')).toBeNull()
    const renamed = graph.createNode('TEXT', frame.id, { name: 'Headline', autoRename: false })
    expect(hoverChipName(renamed, 'FRAME')).toBe('Headline')
  })

  test('sections show no chip', () => {
    const { graph, page } = scene()
    const section = graph.createNode('SECTION', page.id, { name: 'Flows' })
    expect(hoverChipName(section, 'CANVAS')).toBeNull()
  })
})

describe('fitText', () => {
  const measure = (text: string) => [...text].length * 10
  test('keeps text that fits', () => {
    expect(fitText('Card', 40, measure)).toBe('Card')
  })
  test('cuts with an ellipsis to fit', () => {
    const fitted = fitText('Navigation bar', 60, measure)
    expect(fitted).toBe('Navig…')
    expect(measure(fitted)).toBeLessThanOrEqual(60)
  })
  test('drops a trailing space before the ellipsis', () => {
    expect(fitText('Top bar menu', 50, measure)).toBe('Top…')
  })
})

describe('tabularRuns', () => {
  // A narrow 1 and a wide 0, as proportional figures are.
  const widths: Record<string, number> = { '0': 7, '1': 4, ' ': 3, '×': 6 }
  const measure = (text: string) => [...text].reduce((sum, char) => sum + (widths[char] ?? 5), 0)

  test('every digit takes the widest digit cell, so the width does not depend on the digits', () => {
    expect(tabularRuns('11', measure).width).toBe(tabularRuns('00', measure).width)
    expect(tabularRuns('10 × 10', measure).width).toBe(7 * 4 + 3 + 6 + 3)
  })

  test('a narrow digit is centred in its cell', () => {
    const { runs } = tabularRuns('1', measure)
    expect(runs).toEqual([{ text: '1', x: 1.5 }])
  })

  test('text between digits stays one run', () => {
    const { runs } = tabularRuns('Hug 1', measure)
    expect(runs[0]).toEqual({ text: 'Hug ', x: 0 })
    expect(runs[1]?.text).toBe('1')
  })
})
