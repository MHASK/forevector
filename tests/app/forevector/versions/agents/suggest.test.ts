import { describe, expect, test } from 'bun:test'

import { createEditor } from '@open-pencil/core'

import {
  acceptSuggestions,
  beginSuggest,
  refreshSuggestions,
  rejectSuggestions
} from '@/app/forevector/versions/agents/suggest/session'
import { graphFromSnapshot, snapshotDocument } from '@/app/forevector/versions/engine/snapshot'

function setup() {
  const target = createEditor()
  const pageId = target.state.currentPageId
  const graph = target.graph
  const hero = graph.createNode('FRAME', pageId, { name: 'Hero', width: 400, height: 300 })
  const button = graph.createNode('RECTANGLE', hero.id, { name: 'Button', opacity: 1 })
  const footer = graph.createNode('FRAME', pageId, {
    name: 'Footer',
    x: 600,
    width: 400,
    height: 80
  })
  const link = graph.createNode('TEXT', footer.id, { name: 'Link', text: 'About' })
  const base = snapshotDocument(graph)
  const copy = createEditor({ graph: graphFromSnapshot(base) })
  const session = beginSuggest({ taskId: 't', runId: 'r', agent: 'Claude', target, base, copy })
  return { target, copy, session, hero, button, footer, link }
}

describe('a Suggest run', () => {
  test('the agent’s edits of the hidden copy show as suggestions, by frame', () => {
    const { copy, target, session, button, link, hero, footer } = setup()
    copy.graph.updateNode(button.id, { opacity: 0.5 })
    copy.graph.updateNode(link.id, { name: 'Link · dark' })
    const changes = refreshSuggestions(session)
    expect(changes.totals.pieces).toBe(2)
    expect(changes.frames.map((frame) => frame.id).toSorted()).toEqual(
      [hero.id, footer.id].toSorted()
    )
    // Nothing reaches the document until it is accepted.
    expect(target.graph.getNode(button.id)?.opacity).toBe(1)
  })

  test('accepting a frame brings its suggestions in as one step, and they stop showing', () => {
    const { copy, target, session, button, link, hero } = setup()
    copy.graph.updateNode(button.id, { opacity: 0.5 })
    copy.graph.updateNode(link.id, { name: 'Link · dark' })
    const result = acceptSuggestions(session, { frames: [hero.id] }, 'Accepted Claude’s suggestion')
    expect(result.applied).toBe(true)
    expect(target.graph.getNode(button.id)?.opacity).toBe(0.5)
    expect(target.graph.getNode(link.id)?.name).toBe('Link')
    expect(target.undo.peekUndo()?.label).toBe('Accepted Claude’s suggestion')
    expect(session.changes.value?.pieces.map((piece) => piece.id)).toEqual([link.id])
  })

  test('a person’s own edit meanwhile is no suggestion, and accepting keeps it', () => {
    const { copy, target, session, button, link } = setup()
    copy.graph.updateNode(button.id, { opacity: 0.5 })
    target.graph.updateNode(link.id, { name: 'Mine' })
    const changes = refreshSuggestions(session)
    expect(changes.pieces.map((piece) => piece.id)).toEqual([button.id])
    acceptSuggestions(session, { pieces: [button.id] }, 'Accept')
    expect(target.graph.getNode(link.id)?.name).toBe('Mine')
  })

  test('rejecting takes a suggestion out of the copy', () => {
    const { copy, session, button } = setup()
    copy.graph.updateNode(button.id, { opacity: 0.5 })
    expect(rejectSuggestions(session, { pieces: [button.id] })).toEqual([button.id])
    expect(copy.graph.getNode(button.id)?.opacity).toBe(1)
    expect(session.changes.value?.pieces).toEqual([])
  })

  test('a piece accepted shows again when the agent changes it again', () => {
    const { copy, session, button } = setup()
    copy.graph.updateNode(button.id, { opacity: 0.5 })
    acceptSuggestions(session, { pieces: [button.id] }, 'Accept')
    expect(refreshSuggestions(session).pieces).toEqual([])
    copy.graph.updateNode(button.id, { opacity: 0.25 })
    expect(refreshSuggestions(session).pieces.map((piece) => piece.id)).toEqual([button.id])
  })
})
