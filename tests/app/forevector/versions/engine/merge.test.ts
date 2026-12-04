import { describe, expect, test } from 'bun:test'

import { expectDefined } from '@open-pencil/test-support/assert'

import { applyMerge, planMerge } from '@/app/forevector/versions/engine/merge'
import { snapshotDocument } from '@/app/forevector/versions/engine/snapshot'

import {
  addCard,
  addColorVariable,
  addComponent,
  addFillStyle,
  branchFrom,
  childIndex,
  diffBranch,
  makeDoc,
  ORANGE,
  solid
} from './fixtures'

function setup() {
  const doc = makeDoc()
  const card = addCard(doc)
  const base = snapshotDocument(doc.graph)
  return { doc, ...card, base, branch: branchFrom(base) }
}

describe('applyMerge', () => {
  test('replays every piece as one undo step, and undo takes it all back', () => {
    const { doc, base, branch, frame, button, label } = setup()
    branch.updateNode(button.id, { fills: [ORANGE], cornerRadius: 8 })
    branch.deleteNode(label.id)
    const dot = branch.createNode('ELLIPSE', frame.id, { name: 'Dot', x: 300, width: 10 })
    const plan = planMerge(diffBranch(base, branch, doc.graph))
    const result = applyMerge(doc.editor, plan, { label: 'Merged Make it orange (#1)' })
    expect(result).toEqual({ applied: true, refusal: null, problems: [], steps: 3, error: null })

    const graph = doc.graph
    expect(graph.getNode(button.id)?.cornerRadius).toBe(8)
    expect(graph.getNode(button.id)?.fills[0]?.color).toEqual(ORANGE.color)
    expect(graph.getNode(label.id)).toBeUndefined()
    expect(graph.getNode(dot.id)?.parentId).toBe(frame.id)

    expect(doc.editor.undo.undo()).toBe('Merged Make it orange (#1)')
    expect(graph.getNode(button.id)?.cornerRadius).toBe(0)
    expect(graph.getNode(label.id)?.text).toBe('Get started')
    expect(graph.getNode(dot.id)).toBeUndefined()
    expect(doc.editor.undo.redo()).toBe('Merged Make it orange (#1)')
    expect(graph.getNode(dot.id)?.name).toBe('Dot')
  })

  test('keeps main’s own changes and places added layers by their neighbours', () => {
    const { doc, base, branch, frame, button, label } = setup()
    doc.graph.updateNode(label.id, { text: 'Main text' })
    const between = branch.createNode('RECTANGLE', frame.id, { name: 'Between' })
    branch.insertChildAt(between.id, frame.id, 1)
    applyMerge(doc.graph, planMerge(diffBranch(base, branch, doc.graph)))
    expect(doc.graph.getNode(label.id)?.text).toBe('Main text')
    expect(doc.graph.getNode(frame.id)?.childIds).toEqual([button.id, between.id, label.id])
    expect(childIndex(doc.graph, between)).toBe(1)
  })
})

describe('partial merge pulls in what a piece needs', () => {
  test('a layer inside an added frame brings the frame', () => {
    const { doc, base, branch } = setup()
    const frame = branch.createNode('FRAME', doc.pageId, { name: 'Settings', x: 900 })
    const toggle = branch.createNode('RECTANGLE', frame.id, { name: 'Toggle' })
    const plan = planMerge(diffBranch(base, branch, doc.graph), { pieces: [toggle.id] })
    expect(plan.steps.map((step) => [step.pieceId, step.reason])).toEqual([
      [frame.id, 'parent'],
      [toggle.id, 'picked']
    ])
    expect(plan.dependencies.map((step) => step.pieceId)).toEqual([frame.id])
    expect(plan.dependencies[0]?.note).toBe(
      'Needed by Page 1 / Settings / Toggle: goes in Settings'
    )
    applyMerge(doc.graph, plan)
    expect(doc.graph.getNode(toggle.id)?.parentId).toBe(frame.id)
  })

  test('an instance brings its new component; a binding its new variable and collection', () => {
    const { doc, base, frame, button } = setup()
    const branch = branchFrom(base)
    const { component, shape, instance } = addComponent(branch, doc.pageId, frame.id)
    const { variable, collection } = addColorVariable(branch, 'Brand/Accent', ORANGE.color)
    branch.bindVariable(button.id, 'fills/0/color', variable.id)

    const change = diffBranch(base, branch, doc.graph)
    const plan = planMerge(change, { pieces: [instance.id, button.id] })
    const reasons = Object.fromEntries(plan.steps.map((step) => [step.pieceId, step.reason]))
    expect(reasons).toEqual({
      [collection.id]: 'collection',
      [variable.id]: 'variable',
      [component.id]: 'component',
      // The instance's own layer points at it.
      [shape.id]: 'component',
      [instance.id]: 'picked',
      [button.id]: 'picked'
    })
    // Records first, then layers.
    expect(plan.steps.map((step) => step.kind).slice(0, 2)).toEqual(['collection', 'variable'])

    const result = applyMerge(doc.editor, plan, { label: 'Merged' })
    expect(result.applied).toBe(true)
    expect(doc.graph.variables.get(variable.id)?.name).toBe('Brand/Accent')
    expect(doc.graph.getNode(instance.id)?.componentId).toBe(component.id)
    expect(doc.graph.getNode(instance.id)?.childIds).toHaveLength(1)
    expect(doc.graph.getNode(button.id)?.boundVariables['fills/0/color']).toBe(variable.id)
  })

  test('a layer using a new style brings the style, and the style page it lives on', () => {
    const { doc, base, branch, frame } = setup()
    const style = addFillStyle(branch, 'Sand/500', ORANGE)
    const swatch = branch.createNode('RECTANGLE', frame.id, {
      name: 'Swatch',
      fills: [ORANGE],
      fillStyleId: style.styleId
    })
    const plan = planMerge(diffBranch(base, branch, doc.graph), { pieces: [swatch.id] })
    expect(plan.steps.map((step) => [step.kind, step.reason])).toEqual([
      ['page', 'parent'],
      ['style', 'style'],
      ['layer', 'picked']
    ])
    expect(applyMerge(doc.graph, plan).applied).toBe(true)
  })

  test('a frame brings its pieces and the causes of what reaches it', () => {
    const doc = makeDoc()
    const { frame, button } = addCard(doc)
    const other = addCard(doc, 'Pricing', 600)
    const { shape, component } = addComponent(doc.graph, doc.pageId, frame.id)
    const base = snapshotDocument(doc.graph)
    const branch = branchFrom(base)
    branch.updateNode(button.id, { opacity: 0.5 })
    branch.updateNode(other.button.id, { opacity: 0.5 })
    branch.updateNode(shape.id, { fills: [ORANGE] })
    branch.syncInstances(component.id)
    const plan = planMerge(diffBranch(base, branch, doc.graph), { frames: [frame.id] })
    expect(plan.steps.map((step) => [step.pieceId, step.reason])).toEqual([
      [button.id, 'in-frame'],
      [shape.id, 'component']
    ])
    expect(plan.skipped).toEqual([other.button.id])
  })
})

describe('conflicts', () => {
  function conflicted() {
    const { doc, base, branch, button } = setup()
    doc.graph.updateNode(button.id, { fills: [solid(0, 0, 1)] })
    branch.updateNode(button.id, { fills: [ORANGE], cornerRadius: 6 })
    return { doc, button, change: diffBranch(base, branch, doc.graph) }
  }

  test('an unresolved conflict blocks the merge and changes nothing', () => {
    const { doc, button, change } = conflicted()
    const plan = planMerge(change)
    expect(plan.unresolved).toEqual([{ pieceId: button.id, kind: 'property', keys: ['fills'] }])
    const result = applyMerge(doc.editor, plan)
    expect(result.applied).toBe(false)
    expect(result.refusal).toBe('unresolved')
    expect(doc.graph.getNode(button.id)?.cornerRadius).toBe(0)
  })

  test('keeping main’s value writes the rest of the piece', () => {
    const { doc, button, change } = conflicted()
    const plan = planMerge(change, { resolutions: { [button.id]: { fills: 'main' } } })
    expect(plan.steps[0]?.keys).toEqual(['cornerRadius'])
    applyMerge(doc.graph, plan)
    expect(doc.graph.getNode(button.id)?.fills[0]?.color).toEqual({ r: 0, g: 0, b: 1, a: 1 })
    expect(doc.graph.getNode(button.id)?.cornerRadius).toBe(6)
  })

  test('taking the branch’s value writes it over main’s', () => {
    const { doc, button, change } = conflicted()
    applyMerge(doc.graph, planMerge(change, { resolutions: { [button.id]: { fills: 'branch' } } }))
    expect(doc.graph.getNode(button.id)?.fills[0]?.color).toEqual(ORANGE.color)
  })

  test('edit vs delete: keep the branch’s edit to make the layer again, or main’s delete', () => {
    const { doc, base, branch, button, frame } = setup()
    doc.graph.deleteNode(button.id)
    branch.updateNode(button.id, { cornerRadius: 12 })
    const change = diffBranch(base, branch, doc.graph)
    const keepMain = planMerge(change, { resolutions: { [button.id]: 'main' } })
    expect(keepMain.skipped).toEqual([button.id])
    const keepBranch = planMerge(change, { resolutions: { [button.id]: 'branch' } })
    expect(keepBranch.steps[0]?.op).toBe('create')
    applyMerge(doc.graph, keepBranch)
    const back = expectDefined(doc.graph.getNode(button.id), 'button')
    expect(back.parentId).toBe(frame.id)
    expect(back.cornerRadius).toBe(12)
  })
})

describe('validation guard', () => {
  test('a merge that would leave a new problem is refused and rolled back', () => {
    const doc = makeDoc()
    const { button } = addCard(doc)
    const { variable } = addColorVariable(doc.graph, 'Brand/Primary')
    const base = snapshotDocument(doc.graph)
    const branch = branchFrom(base)
    branch.bindVariable(button.id, 'fills/0/color', variable.id)
    branch.updateNode(button.id, { opacity: 0.5 })
    const plan = planMerge(diffBranch(base, branch, doc.graph))
    // Main deletes the variable after the plan was made: the binding would point at nothing.
    doc.graph.removeVariable(variable.id)
    const result = applyMerge(doc.editor, plan, { label: 'Merged' })
    expect(result.applied).toBe(false)
    expect(result.refusal).toBe('problems')
    expect(result.problems.map((item) => [item.kind, item.nodeId, item.ref])).toEqual([
      ['missing-variable', button.id, variable.id]
    ])
    expect(doc.graph.getNode(button.id)?.opacity).toBe(1)
    expect(doc.editor.undo.undo()).toBeNull()
  })
})
