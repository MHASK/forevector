import { describe, expect, test } from 'bun:test'

import { exportFigFile, readFigFile } from '@onnich/core/io/formats/fig'
import type { SceneGraph, SceneNode } from '@onnich/scene-graph'
import { maxOf } from '@onnich/std/arrays'
import { expectDefined } from '@onnich/test-support/assert'

import { buildWelcomeGraph } from '@/app/forevector/welcome/build'
import { welcomeCopy } from '@/app/forevector/welcome/copy'
import { glyphPath } from '@/app/forevector/welcome/kit'

function descendants(graph: SceneGraph, id: string): SceneNode[] {
  return graph.getChildren(id).flatMap((child) => [child, ...descendants(graph, child.id)])
}

function inside(graph: SceneGraph, inner: SceneNode, outer: SceneNode): boolean {
  const a = graph.getAbsolutePosition(inner.id)
  const b = graph.getAbsolutePosition(outer.id)
  return (
    a.x >= b.x &&
    a.y >= b.y &&
    a.x + inner.width <= b.x + outer.width &&
    a.y + inner.height <= b.y + outer.height
  )
}

describe('welcome file', async () => {
  const { graph, pageId, flowStartId } = await buildWelcomeGraph(welcomeCopy())
  const top = graph.getChildren(pageId)
  const frames = top.filter((node) => node.type === 'FRAME')
  const all = descendants(graph, pageId)

  test('lays six short-named columns under the title, and the screens in a section after', () => {
    const columns = frames.toSorted((a, b) => a.x - b.x)
    expect(top.filter((node) => node.type === 'TEXT')).toHaveLength(2)
    expect(columns.map((node) => node.name)).toEqual([
      'A · agent',
      'B · branches',
      'C · components',
      'D · handoff',
      'E · colour',
      'F · team'
    ])
    for (const [index, node] of columns.entries()) {
      if (index > 0) expect(node.x).toBeGreaterThan(columns[index - 1].x + columns[index - 1].width)
    }
    const sections = top.filter((node) => node.type === 'SECTION')
    expect(sections).toHaveLength(1)
    const last = columns[columns.length - 1]
    expect(sections[0].x).toBeGreaterThan(last.x + last.width)
    const screens = graph.getChildren(sections[0].id)
    expect(screens.map((node) => node.type)).toEqual(['FRAME', 'FRAME'])
    for (const screen of screens) expect(inside(graph, screen, sections[0])).toBe(true)
  })

  test('leaves room above every variant for the name the canvas writes there', () => {
    const set = expectDefined(all.find((node) => node.type === 'COMPONENT_SET'))
    const variants = graph.getChildren(set.id)
    const rows = Map.groupBy(variants, (node) => node.y)
    expect([...rows.values()].map((list) => list.length)).toEqual([2, 2])
    const [first, second] = [...rows.values()]
    expect(first[0].y).toBeGreaterThanOrEqual(60)
    const firstBottom = maxOf(first.map((node) => node.y + node.height))
    expect(second[0].y - firstBottom).toBeGreaterThanOrEqual(60)
  })

  test('makes a component set of four variants, used by instances', () => {
    const sets = all.filter((node) => node.type === 'COMPONENT_SET')
    expect(sets).toHaveLength(1)
    const variants = graph.getChildren(sets[0].id)
    expect(variants.map((node) => node.type)).toEqual([
      'COMPONENT',
      'COMPONENT',
      'COMPONENT',
      'COMPONENT'
    ])
    const instances = all.filter((node) => node.type === 'INSTANCE')
    expect(instances).toHaveLength(3)
    const variantIds = new Set(variants.map((node) => node.id))
    for (const instance of instances) expect(variantIds.has(instance.componentId ?? '')).toBe(true)
  })

  test('binds the variants to variables in one collection', () => {
    expect(graph.variableCollections.size).toBe(1)
    const variants = all.filter((node) => node.type === 'COMPONENT')
    const bound = new Set(variants.flatMap((node) => Object.values(node.boundVariables)))
    expect(bound.size).toBeGreaterThanOrEqual(3)
    for (const id of bound) expect(graph.variables.has(id)).toBe(true)
  })

  test('wires the screens: a click goes on, Back comes back, and the first starts a flow', () => {
    const start = graph.getNode(flowStartId)
    expect(start?.flowStartingPoint?.name).toBeTruthy()
    const triggers = all.filter((node) => node.reactions.length > 0)
    const actions = triggers.flatMap((node) => node.reactions.flatMap((r) => r.actions))
    const go = actions.find((action) => action.type === 'NODE')
    const screen = all.find((node) => go?.type === 'NODE' && node.id === go.destinationId)
    expect(screen).toBeDefined()
    expect(screen?.id).not.toBe(flowStartId)
    expect(actions.some((action) => action.type === 'BACK')).toBe(true)
  })

  test('survives a save and a reopen as a .fig', async () => {
    const bytes = await exportFigFile(graph)
    const reopened = await readFigFile(new File([bytes], 'welcome.fig'))
    const [page] = reopened.getPages()
    const reread = descendants(reopened, page.id)
    expect(reread.filter((node) => node.type === 'COMPONENT_SET')).toHaveLength(1)
    expect(reread.filter((node) => node.type === 'INSTANCE')).toHaveLength(3)
    expect(reread.some((node) => node.flowStartingPoint)).toBe(true)
    expect(reread.filter((node) => node.reactions.length > 0)).toHaveLength(2)
  })
})

describe('welcome glyphs', () => {
  test('scale from the 24 unit grid to their size', () => {
    expect(glyphPath('M5 12.5L9.5 17L19 7.5', 12)).toBe('M 2.5 6.25 L 4.75 8.5 L 9.5 3.75')
  })

  test('keep an arc rotation and flags as written', () => {
    expect(glyphPath('M18 9a3 3 0 1 0 0-6', 12)).toBe('M 9 4.5 a 1.5 1.5 0 1 0 0 -3')
  })
})
