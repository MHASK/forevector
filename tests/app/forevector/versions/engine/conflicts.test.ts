import { describe, expect, test } from 'bun:test'

import { expectDefined } from '@open-pencil/test-support/assert'

import { snapshotDocument } from '@/app/forevector/versions/engine/snapshot'

import {
  addCard,
  addColorVariable,
  branchFrom,
  diffBranch,
  makeDoc,
  ORANGE,
  pieceOf,
  solid
} from './fixtures'

const BLUE = solid(0, 0, 1)

function setup() {
  const doc = makeDoc()
  const card = addCard(doc)
  const base = snapshotDocument(doc.graph)
  return { doc, ...card, base, branch: branchFrom(base) }
}

describe('property conflicts', () => {
  test('both sides changed one property to different values', () => {
    const { doc, base, branch, button } = setup()
    doc.graph.updateNode(button.id, { fills: [BLUE] })
    branch.updateNode(button.id, { fills: [ORANGE] })
    const change = diffBranch(base, branch, doc.graph)
    const piece = pieceOf(change, button.id)
    expect(change.twoWay).toBe(false)
    expect(piece.conflict).toBe('property')
    expect(piece.conflictKeys).toEqual(['fills'])
    const row = expectDefined(piece.properties[0], 'row')
    expect(row.mainChanged).toBe(true)
    expect(row.mainText).toBe('#0000FF')
    expect(change.totals.conflicts).toBe(1)
    expect(change.frames[0]?.conflicts).toBe(1)
  })

  test('the same change on both sides, or different properties, do not conflict', () => {
    const { doc, base, branch, button } = setup()
    doc.graph.updateNode(button.id, { fills: [ORANGE], opacity: 0.5 })
    branch.updateNode(button.id, { fills: [ORANGE], cornerRadius: 4 })
    const piece = pieceOf(diffBranch(base, branch, doc.graph), button.id)
    expect(piece.conflict).toBe('none')
    expect(piece.properties.find((row) => row.key === 'fills')?.mainChanged).toBe(true)
    expect(piece.properties.find((row) => row.key === 'cornerRadius')?.mainChanged).toBe(false)
    // Main's own change is not the branch's: no line for it.
    expect(piece.properties.some((row) => row.key === 'opacity')).toBe(false)
  })
})

describe('edit vs delete', () => {
  test('the branch deleted what main edited', () => {
    const { doc, base, branch, label } = setup()
    doc.graph.updateNode(label.id, { text: 'Begin' })
    branch.deleteNode(label.id)
    const piece = pieceOf(diffBranch(base, branch, doc.graph), label.id)
    expect(piece.status).toBe('deleted')
    expect(piece.conflict).toBe('edit-delete')
    expect(piece.deletedOn).toBe('branch')
  })

  test('main deleted what the branch edited; the piece can make it again', () => {
    const { doc, base, branch, button, frame } = setup()
    doc.graph.deleteNode(button.id)
    branch.updateNode(button.id, { cornerRadius: 12 })
    const piece = pieceOf(diffBranch(base, branch, doc.graph), button.id)
    expect(piece.status).toBe('modified')
    expect(piece.conflict).toBe('edit-delete')
    expect(piece.deletedOn).toBe('main')
    expect(piece.replay.node?.id).toBe(button.id)
    expect(piece.replay.place?.parentId).toBe(frame.id)
  })

  test('deleting what nobody else touched is no conflict', () => {
    const { doc, base, branch, label, button } = setup()
    doc.graph.updateNode(button.id, { opacity: 0.2 })
    branch.deleteNode(label.id)
    expect(pieceOf(diffBranch(base, branch, doc.graph), label.id).conflict).toBe('none')
  })

  test('variables: main deleted one the branch revalued', () => {
    const doc = makeDoc()
    const { variable, modeId } = addColorVariable(doc.graph, 'Brand/Primary')
    const base = snapshotDocument(doc.graph)
    const branch = branchFrom(base)
    doc.graph.removeVariable(variable.id)
    expectDefined(branch.variables.get(variable.id), 'variable').valuesByMode[modeId] = ORANGE.color
    const piece = pieceOf(diffBranch(base, branch, doc.graph), variable.id)
    expect(piece.kind).toBe('variable')
    expect(piece.conflict).toBe('edit-delete')
    expect(piece.deletedOn).toBe('main')
    expect(piece.pathText).toBe('Variables / Colors / Brand / Primary')
    expect(piece.properties[0]?.sentence).toBe('Value · Mode 1 #000000 → #FF8000')
  })
})
