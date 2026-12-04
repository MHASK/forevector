import { describe, expect, test } from 'bun:test'

import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { changedProperties, mainValuesIn } from '@/app/forevector/versions/board/main-values'
import { applyMerge, planMerge } from '@/app/forevector/versions/engine/merge'
import { snapshotDocument } from '@/app/forevector/versions/engine/snapshot'
import type { ChangeSet } from '@/app/forevector/versions/engine/types'

import { BLACK, branchFrom, diffBranch, makeDoc, pieceOf } from './fixtures'

/** What the Design panel writes for one radius on all corners. */
function uniformCorners(radius: number): Partial<SceneNode> {
  return {
    cornerRadius: radius,
    independentCorners: false,
    topLeftRadius: radius,
    topRightRadius: radius,
    bottomRightRadius: radius,
    bottomLeftRadius: radius
  }
}

function rounded(radius = 8) {
  const doc = makeDoc()
  const box = doc.graph.createNode('RECTANGLE', doc.pageId, {
    name: 'Box',
    width: 100,
    height: 100,
    fills: [BLACK],
    ...uniformCorners(radius)
  })
  const base = snapshotDocument(doc.graph)
  return { doc, box, base, branch: branchFrom(base) }
}

function sentences(change: ChangeSet, id: string): string[] {
  return pieceOf(change, id).properties.map((row) => row.sentence)
}

describe('corner radius', () => {
  test('one radius on all corners is one line, −1 +1', () => {
    const { box, base, branch } = rounded()
    branch.updateNode(box.id, uniformCorners(24))
    const change = diffBranch(base, branch)
    const piece = pieceOf(change, box.id)
    expect(sentences(change, box.id)).toEqual(['Corner radius 8 → 24'])
    expect(piece.churn).toEqual({ add: 1, del: 1 })
    expect(piece.properties[0]?.mirrored).toContain('topLeftRadius')
  })

  test('one corner edited alone is that corner’s line', () => {
    const { box, base, branch } = rounded()
    branch.updateNode(box.id, { independentCorners: true, topLeftRadius: 24 })
    const change = diffBranch(base, branch)
    expect(sentences(change, box.id)).toEqual(['Top left radius 8 → 24'])
    expect(pieceOf(change, box.id).churn).toEqual({ add: 1, del: 1 })
  })

  test('mixed radii before keep a line per corner that changed', () => {
    const { doc, box } = rounded()
    doc.graph.updateNode(box.id, { independentCorners: true, topLeftRadius: 24 })
    const base = snapshotDocument(doc.graph)
    const branch = branchFrom(base)
    branch.updateNode(box.id, uniformCorners(16))
    expect(sentences(diffBranch(base, branch), box.id)).toEqual([
      'Top left radius 24 → 16',
      'Top right radius 8 → 16',
      'Bottom right radius 8 → 16',
      'Bottom left radius 8 → 16'
    ])
  })

  test('switching corners apart with nothing drawn differently says so', () => {
    const { box, base, branch } = rounded()
    branch.updateNode(box.id, { independentCorners: true })
    expect(sentences(diffBranch(base, branch), box.id)).toEqual(['Independent corners Off → On'])
  })

  test('a corner main edited alone conflicts with the branch’s new radius', () => {
    const { doc, box, base, branch } = rounded()
    doc.graph.updateNode(box.id, { independentCorners: true, topLeftRadius: 4 })
    branch.updateNode(box.id, uniformCorners(24))
    const piece = pieceOf(diffBranch(base, branch, doc.graph), box.id)
    expect(piece.properties.map((row) => row.key)).toEqual([
      'topLeftRadius',
      'topRightRadius',
      'bottomRightRadius',
      'bottomLeftRadius'
    ])
    expect(piece.conflictKeys).toEqual(['topLeftRadius'])
  })

  test('keeping main’s corner keeps it drawn beside the branch’s new radius', () => {
    const { doc, box, base, branch } = rounded()
    doc.graph.updateNode(box.id, { independentCorners: true, topLeftRadius: 4 })
    branch.updateNode(box.id, uniformCorners(24))
    const change = diffBranch(base, branch, doc.graph)
    const plan = planMerge(change, { resolutions: { [box.id]: { topLeftRadius: 'main' } } })
    applyMerge(doc.graph, plan)
    const node = expectDefined(doc.graph.getNode(box.id), 'box')
    expect(node.independentCorners).toBe(true)
    expect([
      node.topLeftRadius,
      node.topRightRadius,
      node.bottomRightRadius,
      node.bottomLeftRadius
    ]).toEqual([4, 24, 24, 24])
  })

  test('keeping main’s radius keeps its corners too', () => {
    const { doc, box, base, branch } = rounded()
    doc.graph.updateNode(box.id, uniformCorners(12))
    branch.updateNode(box.id, { ...uniformCorners(24), opacity: 0.5 })
    const change = diffBranch(base, branch, doc.graph)
    expect(pieceOf(change, box.id).conflictKeys).toEqual(['cornerRadius'])
    const plan = planMerge(change, { resolutions: { [box.id]: { cornerRadius: 'main' } } })
    applyMerge(doc.graph, plan)
    const node = expectDefined(doc.graph.getNode(box.id), 'box')
    expect([node.cornerRadius, node.topLeftRadius, node.bottomRightRadius]).toEqual([12, 12, 12])
    expect(node.opacity).toBe(0.5)
  })

  test('an added layer’s rounded corners are one + line', () => {
    const { doc, base, branch } = rounded()
    const added = branch.createNode('RECTANGLE', doc.pageId, { name: 'New', ...uniformCorners(6) })
    const piece = pieceOf(diffBranch(base, branch), added.id)
    const corner = piece.properties.filter((row) => row.group === 'appearance')
    expect(corner.map((row) => row.sentence)).toEqual(['Corner radius 6'])
    expect(piece.churn.add).toBe(piece.properties.length)
  })
})

describe('stroke weight', () => {
  function stroked(graph: SceneGraph, pageId: string) {
    return graph.createNode('RECTANGLE', pageId, {
      name: 'Card',
      width: 100,
      height: 100,
      strokes: [{ ...BLACK, weight: 1, align: 'INSIDE' }],
      strokeWeight: 1
    })
  }

  test('a new weight is one line, not the strokes that repeat it', () => {
    const doc = makeDoc()
    const card = stroked(doc.graph, doc.pageId)
    const base = snapshotDocument(doc.graph)
    const branch = branchFrom(base)
    branch.updateNode(card.id, { strokeWeight: 4 })
    expect(branch.getNode(card.id)?.strokes[0]?.weight).toBe(4)
    const change = diffBranch(base, branch)
    expect(sentences(change, card.id)).toEqual(['Stroke weight 1 → 4'])
    expect(pieceOf(change, card.id).properties[0]?.mirrored).toContain('strokes')
  })

  test('one side set apart is that side’s line', () => {
    const doc = makeDoc()
    const card = stroked(doc.graph, doc.pageId)
    const base = snapshotDocument(doc.graph)
    const branch = branchFrom(base)
    // As the panel does: the other sides keep the stroke's weight.
    branch.updateNode(card.id, {
      borderTopWeight: 1,
      borderRightWeight: 20,
      borderBottomWeight: 1,
      borderLeftWeight: 1,
      independentStrokeWeights: true
    })
    expect(sentences(diffBranch(base, branch), card.id)).toEqual(['Right stroke weight 1 → 20'])
  })

  test('a new stroke colour is still a stroke line', () => {
    const doc = makeDoc()
    const card = stroked(doc.graph, doc.pageId)
    const base = snapshotDocument(doc.graph)
    const branch = branchFrom(base)
    branch.updateNode(card.id, {
      strokes: [{ ...BLACK, color: { r: 1, g: 0, b: 0, a: 1 }, weight: 1, align: 'INSIDE' }]
    })
    expect(sentences(diffBranch(base, branch), card.id)).toEqual(['Stroke #000000 → #FF0000'])
  })
})

describe('padding', () => {
  function padded() {
    const doc = makeDoc()
    const frame = doc.graph.createNode('FRAME', doc.pageId, {
      name: 'Stack',
      layoutMode: 'VERTICAL',
      width: 200,
      height: 200,
      paddingTop: 8,
      paddingRight: 8,
      paddingBottom: 8,
      paddingLeft: 8
    })
    const base = snapshotDocument(doc.graph)
    return { frame, base, branch: branchFrom(base) }
  }

  test('all sides set together are one line', () => {
    const { frame, base, branch } = padded()
    branch.updateNode(frame.id, {
      paddingTop: 16,
      paddingRight: 16,
      paddingBottom: 16,
      paddingLeft: 16
    })
    const change = diffBranch(base, branch)
    expect(sentences(change, frame.id)).toEqual(['Padding 8 → 16'])
    expect(pieceOf(change, frame.id).churn).toEqual({ add: 1, del: 1 })
    expect(pieceOf(change, frame.id).properties[0]?.group).toBe('layout')
  })

  test('both sides of one axis are one line; a single side is its own', () => {
    const { frame, base, branch } = padded()
    branch.updateNode(frame.id, { paddingLeft: 24, paddingRight: 24, paddingTop: 4 })
    expect(sentences(diffBranch(base, branch), frame.id)).toEqual([
      'Top padding 8 → 4',
      'Horizontal padding 8 → 24'
    ])
  })
})

describe('main values on the board', () => {
  test('the hover lists one corner radius line', () => {
    const { box, base, branch } = rounded()
    branch.updateNode(box.id, uniformCorners(24))
    const changed = changedProperties(diffBranch(base, branch))
    expect(mainValuesIn(changed, box.id, ['appearance'])).toEqual([
      { label: 'Corner radius', value: '8' }
    ])
  })
})
