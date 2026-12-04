import { describe, expect, test } from 'bun:test'

import { expectDefined } from '@open-pencil/test-support/assert'

import { snapshotDocument } from '@/app/forevector/versions/engine/snapshot'
import { clashNotes, rippleNotes } from '@/app/forevector/versions/notes'

import { BLACK, ORANGE, branchFrom, diffBranch, makeDoc } from '../engine/fixtures'

/**
 * A Chip component with a Shape inside, used once in Welcome and once in Pricing; the branch
 * recolours the Shape, and also changes Welcome's title itself.
 */
function chipChange() {
  const doc = makeDoc()
  const { graph, pageId } = doc
  const welcome = graph.createNode('FRAME', pageId, { name: 'Welcome', width: 400, height: 300 })
  const pricing = graph.createNode('FRAME', pageId, {
    name: 'Pricing',
    x: 500,
    width: 400,
    height: 300
  })
  const title = graph.createNode('TEXT', welcome.id, { name: 'Title', text: 'Hi' })
  const chip = graph.createNode('COMPONENT', pageId, {
    name: 'Chip',
    x: 1000,
    width: 80,
    height: 24
  })
  const shape = graph.createNode('RECTANGLE', chip.id, {
    name: 'Shape',
    width: 80,
    height: 24,
    fills: [BLACK]
  })
  expectDefined(graph.createInstance(chip.id, welcome.id, { name: 'Chip' }), 'instance')
  expectDefined(graph.createInstance(chip.id, pricing.id, { name: 'Chip' }), 'instance')
  const base = snapshotDocument(graph)
  const branch = branchFrom(base)
  branch.updateNode(shape.id, { fills: [ORANGE] })
  branch.syncInstances(chip.id)
  branch.updateNode(title.id, { text: 'Hello' })
  return { changes: diffBranch(base, branch), welcome, pricing, shape, title }
}

describe('the Review’s notes', () => {
  test('a ripple names the screens a shared change reaches that the branch did not change', () => {
    const { changes, pricing, shape } = chipChange()
    expect(rippleNotes(changes)).toEqual([
      { causeId: shape.id, causeName: 'Shape', frameIds: [pricing.id] }
    ])
  })

  test('a clash names who else is changing a layer this branch changes', () => {
    const { changes, title } = chipChange()
    const notes = clashNotes(changes, [
      { id: 'b-1', name: 'bea-hero', by: 'bea', byAgent: false, pieceIds: [title.id, 'other'] },
      { id: 'b-2', name: 'elsewhere', by: 'kenji', byAgent: false, pieceIds: ['other'] },
      { id: 'b-3', name: 'unknown', by: 'Claude', byAgent: true, pieceIds: null }
    ])
    expect(notes).toEqual([
      {
        branchId: 'b-1',
        branchName: 'bea-hero',
        by: 'bea',
        byAgent: false,
        layers: [{ id: title.id, name: 'Title' }]
      }
    ])
  })
})
