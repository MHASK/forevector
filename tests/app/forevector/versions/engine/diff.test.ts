import { describe, expect, test } from 'bun:test'

import { expectDefined } from '@open-pencil/test-support/assert'

import { snapshotDocument } from '@/app/forevector/versions/engine/snapshot'

import {
  addCard,
  addColorVariable,
  addFillStyle,
  branchFrom,
  diffBranch,
  makeDoc,
  ORANGE,
  pieceOf
} from './fixtures'

function setup() {
  const doc = makeDoc()
  const card = addCard(doc)
  const other = addCard(doc, 'Pricing', 600)
  const base = snapshotDocument(doc.graph)
  return { doc, ...card, other, base, branch: branchFrom(base) }
}

describe('statuses', () => {
  test('modified: one line per property, in plain words', () => {
    const { base, branch, button } = setup()
    branch.updateNode(button.id, { fills: [ORANGE] })
    const change = diffBranch(base, branch)
    const piece = pieceOf(change, button.id)
    expect(piece.status).toBe('modified')
    expect(piece.properties.map((row) => row.sentence)).toEqual(['Fill #000000 → #FF8000'])
    expect(piece.churn).toEqual({ add: 1, del: 1 })
    expect(piece.pathText).toBe('Page 1 / Welcome / Button')
    expect(change.twoWay).toBe(true)
  })

  test('added: a + line for each property it sets', () => {
    const { base, branch, frame } = setup()
    const dot = branch.createNode('ELLIPSE', frame.id, { name: 'Dot', width: 10, height: 10 })
    const piece = pieceOf(diffBranch(base, branch), dot.id)
    expect(piece.status).toBe('added')
    expect(piece.churn.del).toBe(0)
    expect(piece.churn.add).toBe(piece.properties.length)
    expect(piece.properties.map((row) => row.key)).toContain('width')
    expect(piece.replay.node?.id).toBe(dot.id)
  })

  test('deleted: a − line for each property it had', () => {
    const { base, branch, label } = setup()
    branch.deleteNode(label.id)
    const piece = pieceOf(diffBranch(base, branch), label.id)
    expect(piece.status).toBe('deleted')
    expect(piece.churn.add).toBe(0)
    expect(piece.churn.del).toBe(piece.properties.length)
    expect(piece.properties.find((row) => row.key === 'text')?.before).toBe("'Get started'")
  })

  test('renamed: only the name changed', () => {
    const { base, branch, button } = setup()
    branch.updateNode(button.id, { name: 'Primary' })
    const piece = pieceOf(diffBranch(base, branch), button.id)
    expect(piece.status).toBe('renamed')
    expect(piece.previousName).toBe('Button')
    expect(piece.name).toBe('Primary')
  })

  test('moved: a new parent, named, never by id', () => {
    const { base, branch, button, other } = setup()
    branch.reparentNode(button.id, other.frame.id)
    // Same place in the new frame: only its parent changed.
    branch.updateNode(button.id, { x: 20, y: 20 })
    const change = diffBranch(base, branch)
    const piece = pieceOf(change, button.id)
    expect(piece.status).toBe('moved')
    const row = expectDefined(
      piece.properties.find((item) => item.key === 'parent'),
      'parent row'
    )
    expect(row.sentence).toBe('Parent Welcome → Pricing')
    expect(piece.frameId).toBe(other.frame.id)
  })
})

describe('churn', () => {
  test('a value set from its default is +1, cleared back to it −1, changed −1 +1', () => {
    const { base, branch, button, label } = setup()
    branch.updateNode(button.id, { cornerRadius: 8 })
    branch.updateNode(label.id, { x: 0 })
    const change = diffBranch(base, branch)
    expect(pieceOf(change, button.id).churn).toEqual({ add: 1, del: 0 })
    expect(pieceOf(change, label.id).churn).toEqual({ add: 0, del: 1 })
    expect(change.totals.churn).toEqual({ add: 1, del: 1 })
  })

  test('totals add up the pieces and frames carry their own', () => {
    const { base, branch, button, other } = setup()
    branch.updateNode(button.id, { fills: [ORANGE], opacity: 0.5 })
    branch.updateNode(other.label.id, { text: 'Plans' })
    const change = diffBranch(base, branch)
    // Opacity was at its default: +1 only.
    expect(change.totals.churn).toEqual({ add: 3, del: 2 })
    expect(change.totals.pieces).toBe(2)
    expect(change.frames.map((frame) => [frame.name, frame.status, frame.churn])).toEqual([
      ['Welcome', 'modified', { add: 2, del: 1 }],
      ['Pricing', 'modified', { add: 1, del: 1 }]
    ])
  })
})

describe('labels', () => {
  test('name variables and styles, never ids', () => {
    const { doc, button } = setup()
    const accent = addColorVariable(doc.graph, 'Brand/Accent', ORANGE.color)
    const style = addFillStyle(doc.graph, 'Sand/500', ORANGE)
    const start = snapshotDocument(doc.graph)
    const branch = branchFrom(start)
    branch.bindVariable(button.id, 'fills/0/color', accent.variable.id)
    branch.updateNode(button.id, { fills: [ORANGE] })
    const styled = branch.createNode('RECTANGLE', button.parentId ?? '', {
      name: 'Swatch',
      fills: [ORANGE],
      fillStyleId: style.styleId
    })
    const change = diffBranch(start, branch)
    const text = change.pieces.flatMap((piece) => piece.properties.map((row) => row.sentence))
    expect(text.some((line) => line.includes('Brand/Accent'))).toBe(true)
    expect(pieceOf(change, styled.id).properties.find((row) => row.key === 'fills')?.after).toBe(
      'Sand/500'
    )
    for (const line of text) {
      expect(line).not.toContain(accent.variable.id)
      expect(line).not.toContain(style.styleId)
    }
  })
})

describe('noise filter', () => {
  test('collapsed state and a top-level frame’s canvas position are not changes', () => {
    const { base, branch, frame } = setup()
    branch.updateNode(frame.id, { expanded: !branch.getNode(frame.id)?.expanded, x: 900, y: 40 })
    const change = diffBranch(base, branch)
    expect(change.pieces).toEqual([])
    expect(change.totals.churn).toEqual({ add: 0, del: 0 })
  })

  test('a move under 1px is a nudge', () => {
    const { base, branch, button } = setup()
    branch.updateNode(button.id, { x: 20.4 })
    const change = diffBranch(base, branch)
    const piece = pieceOf(change, button.id)
    expect(piece.nudge).toBe(true)
    expect(change.totals.nudges).toBe(1)
    expect(change.frames[0]?.nudgeOnly).toBe(true)
  })

  test('a z-order move past layers it does not overlap is a nudge; past one it does, not', () => {
    const { base, branch, frame, label } = setup()
    branch.insertChildAt(label.id, frame.id, 0)
    const apart = pieceOf(diffBranch(base, branch), label.id)
    expect(apart.properties.map((row) => row.key)).toEqual(['order'])
    expect(apart.nudge).toBe(true)

    const overlapping = branchFrom(base)
    overlapping.updateNode(label.id, { y: 20 })
    overlapping.insertChildAt(label.id, frame.id, 0)
    const piece = pieceOf(diffBranch(base, overlapping), label.id)
    expect(piece.properties.find((row) => row.key === 'order')?.nudge).toBe(false)
    expect(piece.nudge).toBe(false)
  })

  test('only the layers whose order among the rest changed are reordered', () => {
    const doc = makeDoc()
    const frame = doc.graph.createNode('FRAME', doc.pageId, { name: 'Stack', width: 400 })
    const [first, ...rest] = ['A', 'B', 'C', 'D'].map((name, index) =>
      doc.graph.createNode('RECTANGLE', frame.id, { name, x: index * 100, width: 50, height: 50 })
    )
    const base = snapshotDocument(doc.graph)
    const branch = branchFrom(base)
    branch.insertChildAt(first.id, frame.id, 3)
    const change = diffBranch(base, branch)
    expect(change.pieces.map((piece) => piece.name)).toEqual(['A'])
    expect(pieceOf(change, first.id).properties.map((row) => row.sentence)).toEqual(['Order 1 → 4'])
    expect(rest).toHaveLength(3)
  })
})

describe('frames', () => {
  test('a new frame is added; a deleted one has no view key', () => {
    const { base, branch, doc, other } = setup()
    const fresh = branch.createNode('FRAME', doc.pageId, { name: 'Settings', x: 1200 })
    branch.deleteNode(other.frame.id)
    const change = diffBranch(base, branch)
    const added = expectDefined(
      change.frames.find((frame) => frame.id === fresh.id),
      'added frame'
    )
    const deleted = expectDefined(
      change.frames.find((frame) => frame.id === other.frame.id),
      'deleted frame'
    )
    expect(added.status).toBe('added')
    expect(added.viewKey).not.toBe('')
    expect(deleted.status).toBe('deleted')
    expect(deleted.viewKey).toBe('')
    // The deleted frame's layers go with it: one piece each, not counted twice.
    expect(deleted.pieceIds[0]).toBe(other.frame.id)
  })
})
