import { describe, expect, test } from 'bun:test'

import {
  decodeNodeFromYjs,
  encodeNodeForYjs,
  normalizeSourceMetadata,
  syncEncodedNodeToYMap
} from '#collab/node-codec'
import { writeRecord } from '#collab/records'
import * as Y from 'yjs'

import type { Fill, NodeType, SceneNode } from '@open-pencil/scene-graph'
import { deserializeInstanceOverrideState } from '@open-pencil/scene-graph/instances/overrides'
import { createDefaultNode } from '@open-pencil/scene-graph/node-defaults'

import pinnedDefaults from './fixtures/node-defaults.json'

const NODE_TYPES = Object.keys(pinnedDefaults.byType) as NodeType[]
const TREE_FIELDS = new Set(['parentId', 'childIds', 'parents', 'orderKey', 'page'])

/** A layer's map as a room holds it once a peer's update arrives. */
function received(write: (ynode: Y.Map<unknown>) => void): Y.Map<unknown> {
  const room = new Y.Doc()
  const ynode = new Y.Map<unknown>()
  room.getMap<Y.Map<unknown>>('nodes').set('1:2', ynode)
  write(ynode)
  const peer = new Y.Doc()
  Y.applyUpdate(peer, Y.encodeStateAsUpdate(room))
  const arrived = peer.getMap<Y.Map<unknown>>('nodes').get('1:2')
  if (!arrived) throw new Error('Expected the layer in the room')
  return arrived
}

/** Every field, as releases before sparse layers wrote a layer's map. */
function writeWhole(node: SceneNode, ynode: Y.Map<unknown>): void {
  writeRecord(ynode, encodeNodeForYjs(node), { drop: false })
}

/** A new layer as releases before sparse layers built it: the map's fields over the defaults. */
function createdByEarlierRelease(ynode: Y.Map<unknown>): SceneNode {
  const props: Record<string, unknown> = {}
  for (const [key, value] of ynode.entries()) {
    if (key !== 'textPicture' && !TREE_FIELDS.has(key)) props[key] = value
  }
  props.source = normalizeSourceMetadata(props.source)
  if ('instanceOverrides' in props) {
    props.instanceOverrides = deserializeInstanceOverrideState(props.instanceOverrides)
  }
  return createDefaultNode(() => '1:2', props.type as NodeType, { ...props, textPicture: null })
}

function edited(): SceneNode {
  const fills: Fill[] = [
    { type: 'SOLID', color: { r: 0.2, g: 0.4, b: 0.6, a: 1 }, opacity: 1, visible: true }
  ]
  return createDefaultNode(() => '1:2', 'FRAME', {
    name: 'Card',
    x: 12,
    width: 1440,
    height: 5941,
    opacity: 0.5,
    fills,
    layoutMode: 'VERTICAL',
    itemSpacing: 8,
    clipsContent: true
  })
}

describe('node codec', () => {
  test('copies a byte array from the room to its own bytes, not the update it arrived in', () => {
    const room = new Y.Doc()
    const commandsBlob = Uint8Array.from([1, 0, 0, 0, 0, 2, 0, 0, 128, 63])
    room.getMap<Y.Map<unknown>>('nodes').set('rect:1', new Y.Map())
    const written = room.getMap<Y.Map<unknown>>('nodes').get('rect:1')
    written?.set('derivedTextGlyphs', [{ commandsBlob, x: 0, y: 12, fontSize: 12 }])
    // Padding makes the update far larger than the path, as a whole document does.
    room.getMap('padding').set('bytes', new Uint8Array(1 << 20))
    const peer = new Y.Doc()
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(room))

    const ynode = peer.getMap<Y.Map<unknown>>('nodes').get('rect:1')
    if (!ynode) throw new Error('Expected the layer in the room')
    const [glyph] = decodeNodeFromYjs(ynode).derivedTextGlyphs ?? []

    expect(glyph?.commandsBlob).toEqual(commandsBlob)
    expect(glyph?.commandsBlob.buffer.byteLength).toBe(commandsBlob.byteLength)
  })
  test("keeps a Figma shader paint's reference in either form a peer writes", () => {
    const shader: Fill = {
      type: 'CUSTOM',
      color: { r: 0, g: 0, b: 0, a: 1 },
      opacity: 1,
      visible: true
    }
    const fills: Fill[] = [
      { ...shader, customEffectId: '5:6' },
      { ...shader, customEffectAssetRef: { key: 'abc', version: 'v1' } }
    ]
    const room = new Y.Doc()
    const written = new Y.Map<unknown>()
    room.getMap<Y.Map<unknown>>('nodes').set('rect:1', written)
    written.set('fills', fills)
    const peer = new Y.Doc()
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(room))

    const ynode = peer.getMap<Y.Map<unknown>>('nodes').get('rect:1')
    if (!ynode) {
      throw new Error('Expected the layer in the room')
    }

    expect(decodeNodeFromYjs(ynode).fills).toEqual(fills)
  })

  test('a new layer pins the defaults a sparse layer map reads back as', () => {
    for (const type of NODE_TYPES) {
      const defaults = structuredClone(encodeNodeForYjs(createDefaultNode(() => '', type)))
      // A changed default changes what a field left out of a room means to peers on another
      // release: update the fixture only with a plan for the rooms they share.
      expect(defaults).toEqual({ ...pinnedDefaults.common, ...pinnedDefaults.byType[type] })
    }
  })

  test('writes only the fields a layer changed from its type', () => {
    const ynode = received((map) => syncEncodedNodeToYMap(edited(), map))

    expect([...ynode.keys()].sort()).toEqual(
      [
        'clipsContent',
        'fills',
        'height',
        'id',
        'itemSpacing',
        'layoutMode',
        'name',
        'opacity',
        'type',
        'width',
        'x'
      ].sort()
    )
    const whole = new Y.Map<unknown>()
    new Y.Doc().getMap<Y.Map<unknown>>('nodes').set('1:2', whole)
    writeWhole(edited(), whole)
    expect(whole.size).toBeGreaterThan(150)
  })

  test('a whole layer map and a sparse one read back as the same layer, in either release', () => {
    for (const node of [edited(), createDefaultNode(() => '1:2', 'TEXT', { text: 'Hi' })]) {
      const whole = received((map) => writeWhole(node, map))
      const sparse = received((map) => syncEncodedNodeToYMap(node, map))

      // This release reads both as the layer whole.
      expect(decodeNodeFromYjs(sparse)).toEqual(decodeNodeFromYjs(whole))
      expect(createDefaultNode(() => '1:2', node.type, decodeNodeFromYjs(sparse))).toEqual(node)
      // An earlier release builds the same layer from either.
      expect(createdByEarlierRelease(sparse)).toEqual(createdByEarlierRelease(whole))
      expect(createdByEarlierRelease(sparse)).toEqual(node)
    }
  })

  test('a field a layer map leaves out reads as its default for a peer that has the layer', () => {
    const ynode = received((map) => syncEncodedNodeToYMap(edited(), map))

    const props = decodeNodeFromYjs(ynode)
    expect(props.rotation).toBe(0)
    expect(props.cornerRadius).toBe(0)
    expect(props.visible).toBe(true)
  })

  test('a field changed back to its default reaches the room', () => {
    const node = edited()
    const ynode = received((map) => {
      syncEncodedNodeToYMap(node, map)
      syncEncodedNodeToYMap({ ...node, opacity: 1, rotation: 0 }, map)
    })

    expect(ynode.get('opacity')).toBe(1)
    expect(ynode.has('rotation')).toBe(false)
    expect(decodeNodeFromYjs(ynode).opacity).toBe(1)
  })
})
