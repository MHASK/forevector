import { describe, expect, test } from 'bun:test'

import { SceneGraph, type SceneNode } from '@open-pencil/scene-graph'
import { isConstraintEligible } from '@open-pencil/scene-graph/constraints'
import { layoutSizingOptions } from '@open-pencil/scene-graph/layout'

import {
  layoutPlace,
  layoutRows,
  selectionLayoutRows,
  type LayoutLayer,
  type LayoutParent
} from '@/app/forevector/design/layout-rows'

const base: LayoutLayer = {
  type: 'RECTANGLE',
  layoutMode: 'NONE',
  layoutPositioning: 'AUTO',
  layoutWrap: 'NO_WRAP',
  textAutoResize: 'NONE',
  textTruncation: 'DISABLED',
  maxWidth: null
}

const layer = (patch: Partial<LayoutLayer> = {}): LayoutLayer => ({ ...base, ...patch })
const frame: LayoutParent = { type: 'FRAME', layoutMode: 'NONE' }
const column: LayoutParent = { type: 'FRAME', layoutMode: 'VERTICAL' }
const row: LayoutParent = { type: 'FRAME', layoutMode: 'HORIZONTAL' }
const grid: LayoutParent = { type: 'FRAME', layoutMode: 'GRID' }

describe('a layer in an auto layout', () => {
  test('in flow: Absolute position unchecked, X and Y read-only, no aligns or constraints, Fill', () => {
    const rows = layoutRows({ layer: layer(), parent: column })
    expect(rows.positioning).toBe(true)
    expect(rows.inFlow).toBe(true)
    expect(rows.moves).toBe(false)
    expect(rows.align).toBe(false)
    expect(rows.constraints).toBe(false)
    expect(rows.sizing).toEqual(['FIXED', 'FILL'])
  })

  test('absolute: X, Y, the aligns and constraints come back, and Fill goes', () => {
    const rows = layoutRows({ layer: layer({ layoutPositioning: 'ABSOLUTE' }), parent: column })
    expect(rows.positioning).toBe(true)
    expect(rows.inFlow).toBe(false)
    expect(rows.moves).toBe(true)
    expect(rows.align).toBe(true)
    expect(rows.constraints).toBe(true)
    expect(rows.alignSelf).toBeNull()
    expect(rows.sizing).toEqual(['FIXED'])
  })

  test('aligns itself along the cross axis of a flex, and not in a grid', () => {
    expect(layoutRows({ layer: layer(), parent: column }).alignSelf).toBe('HORIZONTAL')
    expect(layoutRows({ layer: layer(), parent: row }).alignSelf).toBe('VERTICAL')
    expect(layoutRows({ layer: layer(), parent: grid }).alignSelf).toBeNull()
  })

  test('text hugs and fills; a nested auto layout frame hugs and fills', () => {
    expect(layoutRows({ layer: layer({ type: 'TEXT' }), parent: row }).sizing).toEqual([
      'FIXED',
      'HUG',
      'FILL'
    ])
    const nested = layer({ type: 'FRAME', layoutMode: 'HORIZONTAL' })
    expect(layoutRows({ layer: nested, parent: column }).sizing).toEqual(['FIXED', 'HUG', 'FILL'])
  })

  test('size limits apply to an auto layout child', () => {
    expect(layoutRows({ layer: layer(), parent: column }).sizeLimits).toBe(true)
  })
})

describe('a layer outside auto layout', () => {
  test('in a plain frame: constraints and aligns, fixed size only, no positioning', () => {
    const rows = layoutRows({ layer: layer(), parent: frame })
    expect(rows.positioning).toBe(false)
    expect(rows.constraints).toBe(true)
    expect(rows.align).toBe(true)
    expect(rows.moves).toBe(true)
    expect(rows.sizing).toEqual(['FIXED'])
    expect(rows.sizeLimits).toBe(false)
  })

  test('on the page: no constraints, as a page has nothing to pin to', () => {
    const rows = layoutRows({ layer: layer(), parent: null })
    expect(rows.constraints).toBe(false)
    expect(rows.positioning).toBe(false)
  })

  test('in a section: no constraints', () => {
    expect(
      layoutRows({ layer: layer(), parent: { type: 'SECTION', layoutMode: 'NONE' } }).constraints
    ).toBe(false)
  })

  test('in groups, the frame around the outermost group decides the constraints', () => {
    const group: LayoutParent = { type: 'GROUP', layoutMode: 'NONE' }
    expect(
      layoutRows({ layer: layer(), parent: group, host: { parent: frame, positioning: 'AUTO' } })
        .constraints
    ).toBe(true)
    expect(
      layoutRows({ layer: layer(), parent: group, host: { parent: column, positioning: 'AUTO' } })
        .constraints
    ).toBe(false)
    expect(
      layoutRows({
        layer: layer(),
        parent: group,
        host: { parent: column, positioning: 'ABSOLUTE' }
      }).constraints
    ).toBe(true)
  })
})

describe('frames', () => {
  test('without auto layout: the Add button and Clip content, no flex rows', () => {
    const rows = layoutRows({ layer: layer({ type: 'FRAME' }), parent: null })
    expect(rows.addAutoLayout).toBe(true)
    expect(rows.wrapInAutoLayout).toBe(false)
    expect(rows.autoLayout).toBeNull()
    expect(rows.flexWrap).toBe(false)
    expect(rows.crossGap).toBe(false)
    expect(rows.clipContent).toBe(true)
    expect(rows.sizing).toEqual(['FIXED'])
  })

  test('with flex: the flex block and wrap; the cross gap only while wrapping', () => {
    const flex = layoutRows({
      layer: layer({ type: 'FRAME', layoutMode: 'VERTICAL' }),
      parent: null
    })
    expect(flex.autoLayout).toBe('FLEX')
    expect(flex.addAutoLayout).toBe(false)
    expect(flex.flexWrap).toBe(true)
    expect(flex.crossGap).toBe(false)
    expect(flex.sizing).toEqual(['FIXED', 'HUG'])
    expect(flex.sizeLimits).toBe(true)
    const wrapping = layoutRows({
      layer: layer({ type: 'FRAME', layoutMode: 'HORIZONTAL', layoutWrap: 'WRAP' }),
      parent: null
    })
    expect(wrapping.crossGap).toBe(true)
  })

  test('with a grid: the grid block, no flex wrap', () => {
    const rows = layoutRows({ layer: layer({ type: 'FRAME', layoutMode: 'GRID' }), parent: null })
    expect(rows.autoLayout).toBe('GRID')
    expect(rows.flexWrap).toBe(false)
  })

  test('only frames clip; other layers wrap in an auto layout instead', () => {
    const rect = layoutRows({ layer: layer(), parent: null })
    expect(rect.clipContent).toBe(false)
    expect(rect.addAutoLayout).toBe(false)
    expect(rect.wrapInAutoLayout).toBe(true)
    const group = layoutRows({ layer: layer({ type: 'GROUP' }), parent: null })
    expect(group.clipContent).toBe(false)
  })
})

describe('text', () => {
  const text = (patch: Partial<LayoutLayer>) => layer({ type: 'TEXT', ...patch })

  test('auto width cannot truncate, unless it has a max width', () => {
    expect(
      layoutRows({ layer: text({ textAutoResize: 'WIDTH_AND_HEIGHT' }), parent: null }).truncation
    ).toBe(false)
    expect(
      layoutRows({
        layer: text({ textAutoResize: 'WIDTH_AND_HEIGHT', maxWidth: 200 }),
        parent: null
      }).truncation
    ).toBe(true)
  })

  test('auto height and fixed size truncate', () => {
    expect(layoutRows({ layer: text({ textAutoResize: 'HEIGHT' }), parent: null }).truncation).toBe(
      true
    )
    expect(layoutRows({ layer: text({ textAutoResize: 'NONE' }), parent: null }).truncation).toBe(
      true
    )
  })

  test('max lines only while truncation is on', () => {
    expect(layoutRows({ layer: text({ textTruncation: 'DISABLED' }), parent: null }).maxLines).toBe(
      false
    )
    expect(layoutRows({ layer: text({ textTruncation: 'ENDING' }), parent: null }).maxLines).toBe(
      true
    )
    expect(
      layoutRows({
        layer: text({ textAutoResize: 'WIDTH_AND_HEIGHT', textTruncation: 'ENDING' }),
        parent: null
      }).maxLines
    ).toBe(false)
  })

  test('text gets the resize row and size limits; other layers do not', () => {
    const rows = layoutRows({ layer: text({}), parent: null })
    expect(rows.textResize).toBe(true)
    expect(rows.sizeLimits).toBe(true)
    expect(layoutRows({ layer: layer(), parent: null }).textResize).toBe(false)
  })
})

describe('several layers', () => {
  test('mixed parents: no positioning or constraints, but X, Y and the aligns stay', () => {
    const rows = selectionLayoutRows([
      { layer: layer(), parent: column },
      { layer: layer(), parent: frame },
      { layer: layer(), parent: null }
    ])
    expect(rows?.positioning).toBe(false)
    expect(rows?.constraints).toBe(false)
    expect(rows?.moves).toBe(true)
    expect(rows?.align).toBe(true)
    expect(rows?.sizing).toEqual(['FIXED'])
  })

  test('siblings in one flow share Absolute position and their cross axis', () => {
    const rows = selectionLayoutRows([
      { layer: layer(), parent: column },
      { layer: layer({ type: 'TEXT' }), parent: column }
    ])
    expect(rows?.positioning).toBe(true)
    expect(rows?.inFlow).toBe(true)
    expect(rows?.alignSelf).toBe('HORIZONTAL')
    expect(rows?.moves).toBe(false)
    expect(rows?.sizing).toEqual(['FIXED', 'FILL'])
  })

  test('layers in a row and a column have no common cross axis', () => {
    const rows = selectionLayoutRows([
      { layer: layer(), parent: column },
      { layer: layer(), parent: row }
    ])
    expect(rows?.alignSelf).toBeNull()
  })

  test('an empty selection has no rows', () => {
    expect(selectionLayoutRows([])).toBeNull()
  })
})

describe('the rules agree with the scene graph', () => {
  function scene() {
    const graph = new SceneGraph()
    const page = graph.getPages()[0].id
    const plain = graph.createNode('FRAME', page, { width: 200, height: 200 })
    const flex = graph.createNode('FRAME', page, {
      width: 200,
      height: 200,
      layoutMode: 'VERTICAL'
    })
    const group = graph.createNode('GROUP', plain.id, { width: 50, height: 50 })
    const nodes: SceneNode[] = [
      plain,
      flex,
      group,
      graph.createNode('RECTANGLE', page),
      graph.createNode('RECTANGLE', plain.id),
      graph.createNode('RECTANGLE', group.id),
      graph.createNode('RECTANGLE', flex.id),
      graph.createNode('RECTANGLE', flex.id, { layoutPositioning: 'ABSOLUTE' }),
      graph.createNode('TEXT', flex.id),
      graph.createNode('TEXT', plain.id),
      graph.createNode('FRAME', flex.id, { layoutMode: 'HORIZONTAL' }),
      graph.createNode('FRAME', plain.id, { layoutMode: 'GRID' })
    ]
    return { graph, nodes }
  }

  test('sizing matches layoutSizingOptions, and constraints match isConstraintEligible', () => {
    const { graph, nodes } = scene()
    for (const node of nodes) {
      const rows = layoutRows(layoutPlace(graph, node))
      const options = layoutSizingOptions(graph, node)
      expect(rows.sizing).toEqual(options.length > 0 ? options : ['FIXED'])
      expect(rows.constraints).toBe(isConstraintEligible(graph, node))
    }
  })
})
