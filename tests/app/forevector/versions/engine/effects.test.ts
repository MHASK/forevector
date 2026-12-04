import { describe, expect, test } from 'bun:test'

import { sharedStylePatch } from '@open-pencil/scene-graph/shared-styles'
import { reconcileVariableBindings } from '@open-pencil/scene-graph/variables'
import { expectDefined } from '@open-pencil/test-support/assert'

import { snapshotDocument } from '@/app/forevector/versions/engine/snapshot'

import {
  addCard,
  addColorVariable,
  addComponent,
  addFillStyle,
  branchFrom,
  diffBranch,
  makeDoc,
  ORANGE,
  pieceOf
} from './fixtures'

describe('effects count once, under their cause', () => {
  test('a component change reaches its instances without becoming their pieces', () => {
    const doc = makeDoc()
    const { frame } = addCard(doc)
    const { component, shape, instance } = addComponent(doc.graph, doc.pageId, frame.id)
    const base = snapshotDocument(doc.graph)
    const branch = branchFrom(base)
    branch.updateNode(shape.id, { fills: [ORANGE] })
    branch.syncInstances(component.id)
    const copy = expectDefined(branch.getNode(instance.id)?.childIds[0], 'instance child')
    expect(branch.getNode(copy)?.fills[0]?.color).toEqual(ORANGE.color)

    const change = diffBranch(base, branch)
    expect(change.pieces.map((piece) => piece.id)).toEqual([shape.id])
    const cause = pieceOf(change, shape.id)
    expect(cause.isCause).toBe(true)
    const effect = expectDefined(change.effects[0], 'effect')
    expect(effect.kind).toBe('instance')
    expect(effect.causeId).toBe(shape.id)
    expect(effect.frames).toEqual([{ frameId: frame.id, layers: 1 }])
    expect(cause.effectIds).toEqual([effect.id])
    const welcome = expectDefined(
      change.frames.find((item) => item.id === frame.id),
      'frame'
    )
    expect(welcome.status).toBe('affected')
    expect(welcome.causeIds).toEqual([shape.id])
    expect(welcome.affectedLayers).toBe(1)
    // Effects never count: one fill line, −1 +1.
    expect(change.totals.churn).toEqual({ add: 1, del: 1 })
    expect(change.totals.affectedFrames).toBe(1)
  })

  test('a variable change reaches the layers bound to it', () => {
    const doc = makeDoc()
    const { frame, button } = addCard(doc)
    const { variable, modeId } = addColorVariable(doc.graph, 'Brand/Primary')
    doc.graph.bindVariable(button.id, 'fills/0/color', variable.id)
    const base = snapshotDocument(doc.graph)
    const branch = branchFrom(base)
    expectDefined(branch.variables.get(variable.id), 'variable').valuesByMode[modeId] = ORANGE.color
    reconcileVariableBindings(branch, { variables: [variable.id] })
    expect(branch.getNode(button.id)?.fills[0]?.color).toEqual(ORANGE.color)

    const change = diffBranch(base, branch)
    expect(change.pieces.map((piece) => piece.id)).toEqual([variable.id])
    const effect = expectDefined(change.effects[0], 'effect')
    expect(effect.kind).toBe('variable')
    expect(effect.frames).toEqual([{ frameId: frame.id, layers: 1 }])
    expect(effect.sentence).toBe('Brand/Primary · affects 1 layer in 1 frame')
  })

  test('a style change reaches the layers that use it', () => {
    const doc = makeDoc()
    const { frame, button } = addCard(doc)
    const style = addFillStyle(doc.graph, 'Ink')
    const node = expectDefined(doc.graph.getNode(button.id), 'button')
    doc.graph.updateNode(button.id, sharedStylePatch('fill', node, style.styleId, style.node))
    const base = snapshotDocument(doc.graph)
    const branch = branchFrom(base)
    branch.updateNode(style.node.id, { fills: [ORANGE] })
    const styled = expectDefined(branch.getNode(button.id), 'styled')
    const styleNode = expectDefined(branch.getNode(style.node.id), 'style')
    branch.updateNode(button.id, sharedStylePatch('fill', styled, style.styleId, styleNode))

    const change = diffBranch(base, branch)
    const piece = pieceOf(change, style.node.id)
    expect(change.pieces).toHaveLength(1)
    expect(piece.kind).toBe('style')
    expect(piece.styleId).toBe(style.styleId)
    expect(piece.pathText).toBe('Styles / Ink')
    expect(change.effects.map((effect) => [effect.kind, effect.frames])).toEqual([
      ['style', [{ frameId: frame.id, layers: 1 }]]
    ])
  })

  test('a layout change reflows siblings as an effect of the layer that grew', () => {
    const doc = makeDoc()
    const stack = doc.graph.createNode('FRAME', doc.pageId, {
      name: 'Stack',
      layoutMode: 'VERTICAL',
      itemSpacing: 10,
      width: 200,
      height: 200
    })
    const top = doc.graph.createNode('RECTANGLE', stack.id, { name: 'Top', width: 200, height: 40 })
    const below = doc.graph.createNode('RECTANGLE', stack.id, {
      name: 'Below',
      y: 50,
      width: 200,
      height: 40
    })
    const base = snapshotDocument(doc.graph)
    const branch = branchFrom(base)
    branch.updateNode(top.id, { height: 80 })
    branch.updateNode(below.id, { y: 90 })

    const change = diffBranch(base, branch)
    expect(change.pieces.map((piece) => piece.id)).toEqual([top.id])
    expect(change.effects.map((effect) => [effect.kind, effect.causeId, effect.layers])).toEqual([
      ['layout', top.id, 1]
    ])
  })

  test('an edit of its own on an instance child is a piece, not an effect', () => {
    const doc = makeDoc()
    const { frame } = addCard(doc)
    const { instance } = addComponent(doc.graph, doc.pageId, frame.id)
    const base = snapshotDocument(doc.graph)
    const branch = branchFrom(base)
    const copy = expectDefined(branch.getNode(instance.id)?.childIds[0], 'instance child')
    branch.updateNode(copy, { opacity: 0.5 })
    const change = diffBranch(base, branch)
    expect(change.pieces.map((piece) => piece.id)).toEqual([copy])
    expect(change.effects).toEqual([])
  })
})
