import { describe, expect, test } from 'bun:test'

import { expectDefined } from '@open-pencil/test-support/assert'

import { decodeValue, encodeValue } from '@/app/forevector/versions/engine/codec'
import { frameStateKey, snapshotFrameKey } from '@/app/forevector/versions/engine/hash'
import {
  graphFromSnapshot,
  snapshotDocument,
  snapshotNodeState
} from '@/app/forevector/versions/engine/snapshot'

import { addCard, addColorVariable, addComponent, addFillStyle, makeDoc, ORANGE } from './fixtures'

describe('snapshotDocument', () => {
  test('keeps each layer sparse: only fields that differ from its type default', () => {
    const doc = makeDoc()
    const { button } = addCard(doc)
    const snap = snapshotDocument(doc.graph)
    const stored = expectDefined(snap.nodes[button.id], 'button')
    expect(Object.keys(stored.fields).sort()).toEqual(
      ['fills', 'height', 'name', 'width', 'x', 'y'].sort()
    )
    expect(stored.type).toBe('RECTANGLE')
  })

  test('records tree place: parent, index, page, child order', () => {
    const doc = makeDoc()
    const { frame, button, label } = addCard(doc)
    const snap = snapshotDocument(doc.graph)
    const stored = expectDefined(snap.nodes[label.id], 'label')
    expect(stored.parentId).toBe(frame.id)
    expect(stored.index).toBe(1)
    expect(stored.pageId).toBe(doc.pageId)
    expect(snap.nodes[frame.id]?.childIds).toEqual([button.id, label.id])
    expect(snap.pageIds).toContain(doc.pageId)
  })

  test('captures variables, collections, styles and component links', () => {
    const doc = makeDoc()
    const { frame } = addCard(doc)
    const { variable, collection } = addColorVariable(doc.graph, 'Brand/Primary')
    const { styleId } = addFillStyle(doc.graph, 'Sand/500')
    const { component, instance } = addComponent(doc.graph, doc.pageId, frame.id)
    const snap = snapshotDocument(doc.graph)
    expect(snap.variables[variable.id]?.name).toBe('Brand/Primary')
    expect(snap.collections[collection.id]?.name).toBe('Colors')
    expect(snap.styles[styleId]?.name).toBe('Sand/500')
    expect(snap.instances[component.id]).toEqual([instance.id])
  })

  test('is JSON-safe and survives a JSON round trip', () => {
    const doc = makeDoc()
    const { frame, button } = addCard(doc)
    addComponent(doc.graph, doc.pageId, frame.id)
    doc.graph.updateNode(button.id, { opacity: 0.5 })
    const snap = snapshotDocument(doc.graph)
    const text = JSON.stringify(snap)
    const parsed: unknown = JSON.parse(text)
    expect(parsed).toEqual(snap)
  })

  test('encodes bytes, infinities and maps as JSON and decodes them back', () => {
    const bytes = new Uint8Array([1, 2, 250])
    const encoded = encodeValue({ bytes, far: Infinity, map: new Map([['a', 1]]) })
    const text = JSON.stringify(encoded)
    expect(JSON.parse(text)).toEqual(encoded)
    const decoded = decodeValue(encoded)
    expect(decoded).toEqual({ bytes, far: Infinity, map: [['a', 1]] })
  })
})

describe('graphFromSnapshot', () => {
  test('rebuilds a graph with the same layers, fields and order', () => {
    const doc = makeDoc()
    const { frame, button, label } = addCard(doc)
    doc.graph.updateNode(button.id, { fills: [ORANGE], cornerRadius: 8 })
    const snap = snapshotDocument(doc.graph)
    const copy = graphFromSnapshot(snap)
    expect(copy.getNode(frame.id)?.childIds).toEqual([button.id, label.id])
    expect(copy.getNode(button.id)?.cornerRadius).toBe(8)
    expect(copy.getNode(button.id)?.fills[0]?.color).toEqual(ORANGE.color)
    expect(copy.getNode(label.id)?.text).toBe('Get started')
    // Snapshot of the rebuilt graph matches the original.
    const again = snapshotDocument(copy)
    expect(again.nodes).toEqual(snap.nodes)
  })

  test('editing the rebuilt graph leaves the snapshot and the source alone', () => {
    const doc = makeDoc()
    const { button } = addCard(doc)
    const snap = snapshotDocument(doc.graph)
    const copy = graphFromSnapshot(snap)
    copy.updateNode(button.id, { name: 'Changed' })
    expect(doc.graph.getNode(button.id)?.name).toBe('Button')
    expect(snapshotNodeState(snap, button.id)?.name).toBe('Button')
  })
})

describe('frame state keys', () => {
  test('agree between a graph and its snapshot, and change with the frame', () => {
    const doc = makeDoc()
    const { frame, button } = addCard(doc)
    const snap = snapshotDocument(doc.graph)
    expect(frameStateKey(doc.graph, frame.id)).toBe(snapshotFrameKey(snap, frame.id))
    doc.graph.updateNode(button.id, { opacity: 0.4 })
    expect(frameStateKey(doc.graph, frame.id)).not.toBe(snapshotFrameKey(snap, frame.id))
    expect(snapshotFrameKey(snap, 'missing')).toBe('')
  })
})
