import { describe, expect, test } from 'bun:test'

import * as Y from 'yjs'

import {
  overlayMaps,
  REMOTE_BACKLOG_ORIGIN,
  REMOTE_ORIGIN,
  ROOM_UPLOAD_ORIGIN
} from '@onnich/collab'
import { SceneGraph, type CommentThread } from '@onnich/scene-graph'

import {
  changedLayers,
  isLiveEdit,
  placeOf,
  recordEdits,
  type EditAuthor
} from '@/app/forevector/activity/edits'
import { activityByDay, fileActivity } from '@/app/forevector/activity/entries'

const ben: EditAuthor = {
  key: '7',
  name: 'Ben',
  color: { r: 0.2, g: 0.4, b: 0.9, a: 1 },
  agent: false,
  local: false
}

function file() {
  const graph = new SceneGraph()
  const page = graph.getPages()[0] ?? graph.addPage('Page 1')
  const section = graph.createNode('SECTION', page.id, { name: 'Flows' })
  const hero = graph.createNode('FRAME', section.id, { name: 'Hero' })
  const button = graph.createNode('RECTANGLE', hero.id, { name: 'Button' })
  const loose = graph.createNode('FRAME', page.id, { name: 'Footer' })
  return { graph, page, hero, button, loose }
}

describe('who edited where', () => {
  test('an edit counts in the top-level frame it is in, past any section', () => {
    const { graph, page, hero, button } = file()
    expect(placeOf(graph, button.id)).toMatchObject({
      page: { id: page.id },
      frame: { id: hero.id }
    })
    expect(placeOf(graph, page.id)).toMatchObject({ page: { id: page.id }, frame: null })
  })

  test("one person's edits to a frame make one record while they keep at it", () => {
    const { graph, hero, button, loose } = file()
    let records = recordEdits([], graph, ben, [button.id], 1_000)
    records = recordEdits(records, graph, ben, [hero.id], 61_000)
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({ frameId: hero.id, label: 'Hero', since: 1_000, at: 61_000 })
    records = recordEdits(records, graph, ben, [loose.id], 62_000)
    expect(records.map((record) => record.label)).toEqual(['Footer', 'Hero'])
    // Long after, the same frame is a new stretch of editing.
    records = recordEdits(records, graph, ben, [button.id], 62_000 + 11 * 60_000)
    expect(records.map((record) => record.label)).toEqual(['Hero', 'Footer', 'Hero'])
  })

  test('a deletion counts in the frame the layer was deleted from', () => {
    const { graph, hero, button } = file()
    graph.deleteNode(button.id)
    expect(recordEdits([], graph, ben, [button.id], 1_000)).toEqual([])
    const records = recordEdits([], graph, ben, [button.id], 1_000, new Map([[button.id, hero.id]]))
    expect(records[0]).toMatchObject({ frameId: hero.id, label: 'Hero' })
  })

  test("only edits made now count: not the room's document arriving, nor a tab putting its own in", () => {
    expect(isLiveEdit({ local: true, origin: null })).toBe(true)
    expect(isLiveEdit({ local: false, origin: REMOTE_ORIGIN })).toBe(true)
    expect(isLiveEdit({ local: true, origin: ROOM_UPLOAD_ORIGIN })).toBe(false)
    expect(isLiveEdit({ local: false, origin: REMOTE_BACKLOG_ORIGIN })).toBe(false)
    // A copy kept on the device arrives under its own origin.
    expect(isLiveEdit({ local: false, origin: { name: 'indexeddb' } })).toBe(false)
  })
})

describe('the layers a room edit is about', () => {
  test('in a protocol 2 room, the layers whose fields changed and the ones deleted', () => {
    const ydoc = new Y.Doc()
    const { edits, gone } = overlayMaps(ydoc)
    const seen: string[][] = []
    const note = (events: Y.YEvent<Y.AbstractType<unknown>>[]) =>
      seen.push([...changedLayers(events)].sort())
    edits.observeDeep(note)
    gone.observeDeep(note)
    ydoc.transact(() => {
      edits.set('1:2\u001fname', 'Card')
      edits.set('1:2\u001fx', 10)
      edits.set('1:3\u001fnew', true)
    })
    gone.set('1:4', 1)
    expect(seen).toEqual([['1:2', '1:3'], ['1:4']])
  })
})

describe('a file activity', () => {
  test('lists edits, comments, replies and Ready for dev newest first, each leading to its place', () => {
    const { graph, hero, button } = file()
    const at = Date.parse('2026-12-03T10:00:00Z')
    const thread: CommentThread = {
      id: 't1',
      pageId: 'p',
      pageName: 'Page 1',
      nodeId: hero.id,
      nodeName: 'Hero',
      x: 0,
      y: 0,
      author: 'Cy',
      text: 'More contrast',
      createdAt: new Date(at + 1_000).toISOString(),
      updatedAt: new Date(at + 1_000).toISOString(),
      resolved: false,
      replies: [
        { id: 'r1', author: 'Ada', text: 'Done', createdAt: new Date(at + 2_000).toISOString() }
      ]
    }
    const entries = fileActivity({
      fileKey: 'doc',
      edits: recordEdits([], graph, ben, [button.id], at),
      comments: [thread],
      ready: [{ nodeId: hero.id, name: 'Hero', by: { name: 'Ada', user: null }, at: at + 3_000 }]
    })
    expect(entries.map((entry) => [entry.action, entry.where, entry.target?.kind])).toEqual([
      ['markedReady', 'Hero', 'layer'],
      ['replied', 'Hero', 'comment'],
      ['commented', 'Hero', 'comment'],
      ['edited', 'Hero', 'layer']
    ])
    expect(entries.map((entry) => entry.who)).toEqual([
      { kind: 'name', name: 'Ada' },
      { kind: 'name', name: 'Ada' },
      { kind: 'name', name: 'Cy' },
      { kind: 'name', name: 'Ben' }
    ])
  })

  test('falls into days, newest day first', () => {
    const day = (iso: string) => ({
      id: iso,
      at: new Date(iso).getTime(),
      who: { kind: 'name', name: 'Ben' } as const,
      action: 'edited' as const,
      where: null,
      target: null
    })
    const days = activityByDay([
      day('2026-12-04T12:00:00'),
      day('2026-12-04T09:00:00'),
      day('2026-12-02T18:00:00')
    ])
    expect(days.map((entry) => [entry.day, entry.entries.length])).toEqual([
      ['2026-12-04', 2],
      ['2026-12-02', 1]
    ])
  })
})
