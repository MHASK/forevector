import { describe, expect, test } from 'bun:test'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import {
  expectSameGraph,
  fixedGraph,
  folderBytes,
  PNG,
  roundTrip
} from '#core-tests/helpers/tomadora'
import { create as createPRNG, int32, oneOf, real53, type PRNG } from 'lib0/prng'

import { BUILTIN_IO_FORMATS, encodeTomadoraFolder, IORegistry } from '@open-pencil/core/io'
import type { NodeType, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { computeImageHash } from '@open-pencil/scene-graph/images'
import { FIXTURES } from '@open-pencil/test-support/paths'

const PEN_FIXTURES = [
  'pen-layout-defaults.pen',
  'pen-variables.pen',
  'pencil_simple.pen',
  'pencil_button.pen',
  'pen-oracles/probes.pen'
]

const LAYER_TYPES: NodeType[] = [
  'FRAME',
  'RECTANGLE',
  'ELLIPSE',
  'TEXT',
  'GROUP',
  'SECTION',
  'COMPONENT',
  'VECTOR',
  'LINE',
  'STAR',
  'POLYGON'
]
const CONTAINERS = new Set<NodeType>(['CANVAS', 'FRAME', 'GROUP', 'SECTION', 'COMPONENT'])
const NAMES = ['Home', 'home', 'Card / Big', 'Ünïcödé', '日本語', '🍅 Tomato', 'a"quote"', '', '..']

function randomName(prng: PRNG): string {
  return `${oneOf(prng, NAMES)}${int32(prng, 0, 3) === 0 ? ` ${int32(prng, 0, 99)}` : ''}`
}

function randomNumber(prng: PRNG): number {
  return oneOf(prng, [0, 1, -1, 0.5, 1e-9, 1234.5678, Math.round(real53(prng) * 1000) / 7])
}

/** A seeded run of edits of every kind on one document. */
function editedGraph(seed: number, steps: number): SceneGraph {
  const prng = createPRNG(seed)
  const graph = fixedGraph()
  const layers = (): SceneNode[] =>
    [...graph.nodes.values()].filter((node) => node.id !== graph.rootId)
  const containers = () => layers().filter((node) => CONTAINERS.has(node.type))
  for (let step = 0; step < steps; step++) {
    const roll = int32(prng, 0, 99)
    const node = oneOf(prng, layers())
    if (roll < 35) {
      graph.createNode(oneOf(prng, LAYER_TYPES), oneOf(prng, containers()).id, {
        name: randomName(prng),
        x: randomNumber(prng),
        y: randomNumber(prng),
        width: Math.abs(randomNumber(prng)) + 1,
        height: Math.abs(randomNumber(prng)) + 1
      })
    } else if (roll < 60 && node.type !== 'CANVAS') {
      graph.updateNode(node.id, {
        [oneOf(prng, ['x', 'y', 'opacity', 'rotation', 'cornerRadius'])]: randomNumber(prng),
        visible: int32(prng, 0, 4) > 0,
        name: randomName(prng),
        fills: [
          {
            type: 'SOLID',
            color: { r: real53(prng), g: real53(prng), b: real53(prng), a: 1 },
            opacity: 1,
            visible: true
          }
        ],
        pluginData: [
          { pluginId: 'fuzz', key: 'step', value: JSON.stringify({ step, seed, list: [step] }) }
        ]
      })
      if (node.type === 'TEXT') graph.updateNode(node.id, { text: `Step ${step} ✓\nnext line` })
    } else if (roll < 70 && node.type !== 'CANVAS') {
      const parent = oneOf(prng, containers())
      const inside = graph.isDescendant(parent.id, node.id)
      if (parent.id !== node.id && !inside) graph.reparentNode(node.id, parent.id)
    } else if (roll < 78 && node.type !== 'CANVAS') {
      graph.deleteNode(node.id)
    } else if (roll < 82) {
      graph.addPage(randomName(prng))
    } else if (roll < 88) {
      const collection = graph.createCollection(randomName(prng))
      graph.createMode(collection.id, 'Dark')
      const variable = graph.createVariable(randomName(prng), 'FLOAT', collection.id, step)
      graph.createVariable(`${variable.name} alias`, 'FLOAT', collection.id, {
        aliasId: variable.id
      })
    } else if (roll < 92) {
      const bytes = PNG.slice()
      bytes[bytes.length - 1] = step % 256
      graph.images.set(computeImageHash(bytes), bytes)
    } else if (node.type !== 'CANVAS') {
      // A layer pulled out of the tree but kept, as a partial merge can leave one.
      const parent = graph.getNode(node.parentId ?? '')
      if (parent) parent.childIds = parent.childIds.filter((id) => id !== node.id)
    }
  }
  return graph
}

describe('.tomadora documents', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    test(`reads back a document after seeded random edits (seed ${seed})`, async () => {
      const graph = editedGraph(seed, 400)
      const result = await roundTrip(graph)
      expectSameGraph(result.graph, graph)
      expect(encodeTomadoraFolder(result.graph)).toEqual(encodeTomadoraFolder(graph))
    })
  }

  for (const fixture of PEN_FIXTURES) {
    test(`reads back ${fixture} as read from .pen`, async () => {
      const path = join(FIXTURES, fixture)
      const io = new IORegistry(BUILTIN_IO_FORMATS)
      const { graph } = await io.readDocument({
        name: path,
        data: new Uint8Array(await readFile(path)),
        readAsset: async (asset) =>
          new Uint8Array(await readFile(join(dirname(path), asset)).catch(() => new Uint8Array()))
      })
      const result = await roundTrip(graph)
      expectSameGraph(result.graph, graph)
    })
  }

  test('writes and reads a 10,000-layer document in good time', async () => {
    const graph = fixedGraph()
    const page = graph.getPages()[0]
    for (let f = 0; f < 100; f++) {
      const frame = graph.createNode('FRAME', page.id, {
        name: `Screen ${f}`,
        x: f * 500,
        width: 400,
        height: 800
      })
      for (let i = 0; i < 99; i++) {
        graph.createNode(i % 3 === 0 ? 'TEXT' : 'RECTANGLE', frame.id, {
          name: `Item ${i}`,
          y: i * 8,
          width: 300,
          height: 6,
          text: i % 3 === 0 ? `Row ${i}` : '',
          fills: [
            {
              type: 'SOLID',
              color: { r: i / 99, g: 0.5, b: 0.25, a: 1 },
              opacity: 1,
              visible: true
            }
          ]
        })
      }
    }
    expect(graph.nodes.size).toBeGreaterThanOrEqual(10_000)
    const encodeStart = performance.now()
    const files = encodeTomadoraFolder(graph)
    const encodeMs = performance.now() - encodeStart
    const bytes = folderBytes(files)
    const size = [...bytes.values()].reduce((total, file) => total + file.byteLength, 0)
    const decodeStart = performance.now()
    const { decodeTomadoraFolder } = await import('@open-pencil/core/io')
    const result = await decodeTomadoraFolder(async (path) => bytes.get(path) ?? null)
    const decodeMs = performance.now() - decodeStart
    console.debug(
      `10k layers: ${files.length} files, ${(size / 1024 / 1024).toFixed(1)} MiB, encode ${encodeMs.toFixed(0)} ms, decode ${decodeMs.toFixed(0)} ms`
    )
    expect(result.graph.nodes.size).toBe(graph.nodes.size)
    expect(encodeMs).toBeLessThan(5000)
    expect(decodeMs).toBeLessThan(5000)
  })
})
