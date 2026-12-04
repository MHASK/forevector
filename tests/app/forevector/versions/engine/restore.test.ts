import { describe, expect, test } from 'bun:test'

import { expectDefined } from '@open-pencil/test-support/assert'

import { bringBack } from '@/app/forevector/versions/engine/bring-back'
import { snapshotDocument } from '@/app/forevector/versions/engine/snapshot'
import { newProblems, validateGraph } from '@/app/forevector/versions/engine/validate'

import { addCard, addColorVariable, addComponent, makeDoc, ORANGE } from './fixtures'

describe('validateGraph', () => {
  test('a fresh document has no problems', () => {
    const doc = makeDoc()
    const { frame } = addCard(doc)
    addComponent(doc.graph, doc.pageId, frame.id)
    expect(validateGraph(doc.graph)).toEqual([])
  })

  test('finds each kind of problem', () => {
    const doc = makeDoc()
    const { frame, button, label } = addCard(doc)
    const { instance } = addComponent(doc.graph, doc.pageId, frame.id)
    const graph = doc.graph
    graph.updateNode(instance.id, { componentId: 'gone' })
    graph.updateNode(button.id, { boundVariables: { opacity: 'no-variable' } })
    graph.updateNode(label.id, { fillStyleId: 'S:gone,' })
    const frameNode = expectDefined(graph.getNode(frame.id), 'frame')
    frameNode.childIds.push(button.id, 'ghost')

    const kinds = new Map(validateGraph(graph).map((item) => [`${item.kind}:${item.nodeId}`, item]))
    expect(kinds.get(`missing-component:${instance.id}`)?.ref).toBe('gone')
    expect(kinds.get(`missing-variable:${button.id}`)?.ref).toBe('no-variable')
    expect(kinds.get(`missing-style:${label.id}`)?.ref).toBe('S:gone,')
    expect(kinds.get(`duplicate-child:${button.id}`)?.ref).toBe(frame.id)
    expect(kinds.get(`orphan:${frame.id}`)?.ref).toBe('ghost')
    expect(kinds.get(`missing-style:${label.id}`)?.message).toBe('Label uses a style that is gone')
  })

  test('finds cycles, and newProblems keeps only what is new', () => {
    const doc = makeDoc()
    const { frame, button } = addCard(doc)
    const before = validateGraph(doc.graph)
    expectDefined(doc.graph.getNode(frame.id), 'frame').parentId = button.id
    const after = validateGraph(doc.graph)
    expect(after.some((item) => item.kind === 'cycle')).toBe(true)
    expect(newProblems(after, after)).toEqual([])
    expect(newProblems(before, after)).toHaveLength(after.length)
  })
})

describe('bringBack', () => {
  test('makes a deleted frame again with its layers, as its own undo step', () => {
    const doc = makeDoc()
    const { frame, button, label } = addCard(doc)
    const snap = snapshotDocument(doc.graph)
    doc.graph.deleteNode(frame.id)
    const result = bringBack(doc.editor, frame.id, snap)
    expect(result).toEqual({ restored: true, op: 'create', problems: [], refusal: null })
    expect(doc.graph.getNode(frame.id)?.childIds).toEqual([button.id, label.id])
    expect(doc.graph.getNode(label.id)?.text).toBe('Get started')
    expect(doc.editor.undo.undo()).toBe('Brought back Welcome')
    expect(doc.graph.getNode(frame.id)).toBeUndefined()
  })

  test('puts a changed layer’s fields back, defaults included, and nothing else', () => {
    const doc = makeDoc()
    const { button, label } = addCard(doc)
    const snap = snapshotDocument(doc.graph)
    doc.graph.updateNode(button.id, { fills: [ORANGE], cornerRadius: 8, name: 'Primary' })
    doc.graph.updateNode(label.id, { text: 'Kept' })
    const result = bringBack(doc.graph, button.id, snap)
    expect(result.op).toBe('update')
    const node = expectDefined(doc.graph.getNode(button.id), 'button')
    expect(node.cornerRadius).toBe(0)
    expect(node.name).toBe('Button')
    expect(node.fills[0]?.color).toEqual({ r: 0, g: 0, b: 0, a: 1 })
    expect(doc.graph.getNode(label.id)?.text).toBe('Kept')
  })

  test('removes a layer the snapshot never had', () => {
    const doc = makeDoc()
    const { frame } = addCard(doc)
    const snap = snapshotDocument(doc.graph)
    const extra = doc.graph.createNode('RECTANGLE', frame.id, { name: 'Extra' })
    expect(bringBack(doc.graph, extra.id, snap).op).toBe('delete')
    expect(doc.graph.getNode(extra.id)).toBeUndefined()
  })

  test('a layer whose parent is gone goes under the nearest one still there', () => {
    const doc = makeDoc()
    const { frame, button } = addCard(doc)
    const snap = snapshotDocument(doc.graph)
    doc.graph.deleteNode(frame.id)
    expect(bringBack(doc.graph, button.id, snap).op).toBe('create')
    expect(doc.graph.getNode(button.id)?.parentId).toBe(doc.pageId)
  })

  test('brings back a variable', () => {
    const doc = makeDoc()
    const { variable } = addColorVariable(doc.graph, 'Brand/Primary')
    const snap = snapshotDocument(doc.graph)
    expectDefined(doc.graph.variables.get(variable.id), 'variable').name = 'Renamed'
    expect(bringBack(doc.graph, variable.id, snap).op).toBe('update')
    expect(doc.graph.variables.get(variable.id)?.name).toBe('Brand/Primary')
  })

  test('says so when there is nothing to bring back', () => {
    const doc = makeDoc()
    const { button } = addCard(doc)
    const snap = snapshotDocument(doc.graph)
    expect(bringBack(doc.graph, 'nowhere', snap)).toEqual({
      restored: false,
      op: 'none',
      problems: [],
      refusal: 'missing'
    })
    expect(bringBack(doc.graph, button.id, snap)).toEqual({
      restored: false,
      op: 'none',
      problems: [],
      refusal: null
    })
  })
})
