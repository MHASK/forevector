import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import { parseRoomInput } from '@/app/collab/room/id'
import {
  parsePrototypeLink,
  prototypeLinkFromRoute,
  prototypeLinkURL
} from '@/app/forevector/prototype/link'
import { linkStart } from '@/app/forevector/prototype/viewer'
import { tabAddressFor } from '@/app/tabs/address'

const ROOM = 'abcdefghij0123456789abcdefghij01'

describe('prototype links', () => {
  test('a link names its room, page and frame, and reads back', () => {
    const url = prototypeLinkURL('https://tomadora.com/', {
      roomId: ROOM,
      pageId: '0:1',
      startId: '12:34'
    })
    expect(url).toBe(`https://tomadora.com/proto/${ROOM}?page=0%3A1&start=12%3A34`)
    expect(parsePrototypeLink(url)).toEqual({ roomId: ROOM, pageId: '0:1', startId: '12:34' })
    expect(parsePrototypeLink(`/proto/${ROOM}/`)).toEqual({
      roomId: ROOM,
      pageId: null,
      startId: null
    })
  })

  test('only a room ID makes a link, and a room link stays a room link', () => {
    expect(parsePrototypeLink('https://tomadora.com/proto/not-a-room')).toBeNull()
    expect(parsePrototypeLink(`https://tomadora.com/rooms/${ROOM}`)).toBeNull()
    expect(parseRoomInput(`https://tomadora.com/proto/${ROOM}`)).toBeNull()
    expect(prototypeLinkFromRoute(ROOM, { page: ['0:1', '0:2'], start: '' })).toEqual({
      roomId: ROOM,
      pageId: '0:1',
      startId: null
    })
  })

  test('the address stays on the link while its room is on screen', () => {
    const shown = { path: `/proto/${ROOM}`, query: { start: '1:2' } }
    expect(tabAddressFor(ROOM, null, shown)).toEqual(shown)
    expect(tabAddressFor(ROOM, null, { path: '/', query: {} }).path).toBe(`/rooms/${ROOM}`)
  })

  test('it plays from its frame, else where Present would start', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const first = graph.createNode('FRAME', page.id, { name: 'First', width: 100, height: 100 })
    const second = graph.createNode('FRAME', page.id, {
      name: 'Second',
      x: 200,
      width: 100,
      height: 100
    })
    const store = { graph, state: { currentPageId: page.id } } as Parameters<typeof linkStart>[0]
    expect(linkStart(store, { pageId: page.id, startId: second.id })).toEqual({
      pageId: page.id,
      startId: second.id
    })
    expect(linkStart(store, { pageId: 'gone', startId: null })).toEqual({
      pageId: page.id,
      startId: first.id
    })
  })
})
