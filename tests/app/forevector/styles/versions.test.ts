import { describe, expect, test } from 'bun:test'

import { createEditor } from '@open-pencil/core'
import { expectDefined } from '@open-pencil/test-support/assert'

import { applyMerge, planMerge } from '@/app/forevector/versions/engine/merge'
import { snapshotDocument } from '@/app/forevector/versions/engine/snapshot'

import {
  addCard,
  BLACK,
  branchFrom,
  diffBranch,
  makeDoc,
  ORANGE
} from '../versions/engine/fixtures'

/** A card whose button uses a color style made in the panel, and a branch made from it. */
function setup() {
  const doc = makeDoc()
  const card = addCard(doc)
  const styleId = expectDefined(
    doc.editor.createSharedStyle('fill', {
      name: 'Brand/Ink',
      from: card.button.id,
      applyTo: [card.button.id]
    }),
    'style'
  )
  const base = snapshotDocument(doc.graph)
  const branch = branchFrom(base)
  return { doc, ...card, styleId, base, branch, branchEditor: createEditor({ graph: branch }) }
}

describe('styles authored on a branch', () => {
  test('an edited style shows in Review as a style, reaching the layers using it', () => {
    const { doc, frame, button, styleId, base, branch, branchEditor } = setup()
    branchEditor.updateSharedStyle(styleId, { fills: [ORANGE], description: 'Warm' })
    expect(branch.getNode(button.id)?.fills[0]?.color).toEqual(ORANGE.color)

    const change = diffBranch(base, branch, doc.graph)
    const style = expectDefined(change.pieces.find((piece) => piece.kind === 'style'))
    expect(style.styleId).toBe(styleId)
    expect(style.pathText).toBe('Styles / Brand / Ink')
    expect(change.effects.map((effect) => [effect.kind, effect.frames])).toEqual([
      ['style', [{ frameId: frame.id, layers: 1 }]]
    ])

    expect(applyMerge(doc.editor, planMerge(change)).applied).toBe(true)
    expect(doc.editor.listSharedStyles('fill')[0]?.description).toBe('Warm')
    expect(doc.graph.getNode(button.id)?.fills[0]?.color).toEqual(ORANGE.color)
  })

  test('a style made and applied on a branch merges with the layer using it', () => {
    const { doc, label, base, branch, branchEditor } = setup()
    const made = expectDefined(
      branchEditor.createSharedStyle('fill', { name: 'Brand/Sand', applyTo: [label.id] })
    )
    const change = diffBranch(base, branch, doc.graph)
    expect(change.pieces.some((piece) => piece.kind === 'style' && piece.status === 'added')).toBe(
      true
    )
    expect(applyMerge(doc.editor, planMerge(change)).applied).toBe(true)
    expect(doc.editor.listSharedStyles('fill').map((style) => style.name)).toEqual([
      'Brand/Ink',
      'Brand/Sand'
    ])
    expect(doc.graph.getNode(label.id)?.fillStyleId).toBe(made)
  })

  test('a style deleted on a branch merges, and its layers keep the value', () => {
    const { doc, button, styleId, base, branch, branchEditor } = setup()
    branchEditor.deleteSharedStyles([styleId])
    const change = diffBranch(base, branch, doc.graph)
    expect(
      change.pieces.some((piece) => piece.kind === 'style' && piece.status === 'deleted')
    ).toBe(true)
    expect(applyMerge(doc.editor, planMerge(change)).applied).toBe(true)
    expect(doc.editor.listSharedStyles()).toEqual([])
    expect(doc.graph.getNode(button.id)).toMatchObject({ fillStyleId: null, fills: [BLACK] })
  })

  test('a renamed and reordered style merges in its new place', () => {
    const { doc, button, styleId } = setup()
    const second = expectDefined(
      doc.editor.createSharedStyle('fill', { name: 'Brand/Paper', from: button.id })
    )
    const base = snapshotDocument(doc.graph)
    const branch = branchFrom(base)
    const branchEditor = createEditor({ graph: branch })
    branchEditor.moveSharedStyle(second, { before: styleId, name: 'Base/Paper' })

    const change = diffBranch(base, branch, doc.graph)
    expect(change.pieces.filter((piece) => piece.kind === 'style')).toHaveLength(1)
    expect(applyMerge(doc.editor, planMerge(change)).applied).toBe(true)
    expect(doc.editor.listSharedStyles('fill').map((style) => style.name)).toEqual([
      'Base/Paper',
      'Brand/Ink'
    ])
  })
})
