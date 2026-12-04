/**
 * Forevector: `.tomadora` folder test helpers: a folder held in memory, a reader over it, the
 * check that two graphs hold the same document, and a document that uses every kind of value
 * the format writes.
 */
import { expect } from 'bun:test'

import { toUint8Array } from 'js-base64'

import {
  decodeTomadoraFolder,
  encodeTomadoraFolder,
  type TomadoraFile,
  type TomadoraReadResult
} from '@open-pencil/core/io'
import { SceneGraph, type SceneNode } from '@open-pencil/scene-graph'
import { GeometryCommand } from '@open-pencil/scene-graph/geometry'
import { computeImageHash } from '@open-pencil/scene-graph/images'
import { OPEN_PENCIL_PLUGIN_ID } from '@open-pencil/scene-graph/plugin-data'
import { expectDefined } from '@open-pencil/test-support/assert'

/** A 2 × 1 PNG. */
export const PNG = toUint8Array(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADElEQVR4nGP8zwACAAYIAQFazwZIAAAAAElFTkSuQmCC'
)

const encoder = new TextEncoder()

/** A folder's files by path, as bytes. */
export function folderBytes(files: readonly TomadoraFile[]): Map<string, Uint8Array> {
  return new Map(
    files.map((file) => [
      file.path,
      typeof file.data === 'string' ? encoder.encode(file.data) : file.data
    ])
  )
}

/** A reader over files held in memory. */
export function memoryReader(files: ReadonlyMap<string, Uint8Array>) {
  return async (path: string) => files.get(path) ?? null
}

/** The folder `graph` writes, read back. */
export async function roundTrip(graph: SceneGraph): Promise<TomadoraReadResult> {
  return decodeTomadoraFolder(memoryReader(folderBytes(encodeTomadoraFolder(graph))))
}

/** Text of a folder's JSON file. */
export function textOf(files: readonly TomadoraFile[], path: string): string {
  const file = expectDefined(
    files.find((entry) => entry.path === path),
    path
  )
  if (typeof file.data !== 'string') throw new Error(`${path} is bytes`)
  return file.data
}

/** `value` with -0 as 0: the format writes numbers as JSON does, which has no -0. */
function zeroed(value: unknown): unknown {
  if (Object.is(value, -0)) return 0
  if (Array.isArray(value)) return value.map(zeroed)
  if (value instanceof Map) return new Map([...value].map(([key, item]) => [key, zeroed(item)]))
  if (value instanceof Set || value instanceof Uint8Array) return value
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, zeroed(item)]))
  }
  return value
}

function nodeState(node: SceneNode): unknown {
  const { textPicture: _picture, ...rest } = node
  return zeroed(rest)
}

/**
 * That `actual` holds the same document as `expected`: every layer with every field (caches
 * that are rebuilt aside), the tree, variables, images and the document's own settings.
 */
export function expectSameGraph(actual: SceneGraph, expected: SceneGraph): void {
  expect(actual.rootId).toBe(expected.rootId)
  expect(actual.documentKind).toBe(expected.documentKind)
  expect(actual.documentColorSpace).toBe(expected.documentColorSpace)
  expect(actual.figKiwiVersion).toBe(expected.figKiwiVersion)
  expect(actual.figSchemaDeflated).toEqual(expected.figSchemaDeflated)
  expect([...actual.enabledLibraries]).toEqual([...expected.enabledLibraries])
  expect(Object.fromEntries(actual.images)).toEqual(Object.fromEntries(expected.images))
  expect(Object.fromEntries(actual.variableCollections)).toEqual(
    Object.fromEntries(expected.variableCollections)
  )
  expect(zeroed(Object.fromEntries(actual.variables))).toEqual(
    zeroed(Object.fromEntries(expected.variables))
  )
  expect([...actual.nodes.keys()].toSorted()).toEqual([...expected.nodes.keys()].toSorted())
  for (const [id, node] of expected.nodes) {
    expect([id, nodeState(expectDefined(actual.nodes.get(id), id))]).toEqual([id, nodeState(node)])
  }
  // The indexes are built from the layers, as reading any document builds them; a reader may
  // leave the original's behind, so they are checked against the layers rather than it.
  const instances = new Map<string, string[]>()
  const connectors: string[] = []
  for (const node of expected.nodes.values()) {
    if (node.type === 'CONNECTOR') connectors.push(node.id)
    if (node.type !== 'INSTANCE' || !node.componentId) continue
    instances.set(node.componentId, [...(instances.get(node.componentId) ?? []), node.id])
  }
  expect(
    Object.fromEntries([...actual.instanceIndex].map(([id, set]) => [id, [...set].toSorted()]))
  ).toEqual(Object.fromEntries([...instances].map(([id, list]) => [id, list.toSorted()])))
  expect([...actual.connectorIds].toSorted()).toEqual(connectors.toSorted())
}

/** A graph whose ids count up from `1:1`, the same on every run. */
export function fixedGraph(): SceneGraph {
  let next = 0
  return new SceneGraph(() => `1:${++next}`)
}

/** Geometry blob bytes: `[command, ...xy]` per entry. */
export function geometryBlob(commands: ReadonlyArray<readonly number[]>): Uint8Array {
  const size = commands.reduce((total, [, ...xy]) => total + 1 + xy.length * 4, 0)
  const out = new Uint8Array(size)
  const view = new DataView(out.buffer)
  let offset = 0
  for (const [command, ...xy] of commands) {
    out[offset++] = command
    for (const value of xy) {
      view.setFloat32(offset, value, true)
      offset += 4
    }
  }
  return out
}

/**
 * A document with something of every kind the format writes: pages (one internal), sections,
 * frames, components and an instance with overrides, a connector, geometry, an image, large
 * bytes, numbers JSON lacks, plugin data with JSON, comments and design memory, variables with
 * modes and an alias, a layer outside the tree, a child listed twice, a missing child, and two
 * layers whose file names collide.
 */
export function richGraph(): SceneGraph {
  const graph = fixedGraph()
  graph.documentKind = 'board'
  graph.documentColorSpace = 'display-p3'
  graph.figKiwiVersion = 101
  graph.figSchemaDeflated = new Uint8Array([1, 2, 3, 4])
  graph.enabledLibraries = new Map([
    ['lib-b', { libraryId: 'lib-b', revisionId: 'r2', enabled: true }],
    ['lib-a', { libraryId: 'lib-a', revisionId: 'r1', enabled: false }]
  ])
  const root = expectDefined(graph.getNode(graph.rootId), 'root')
  const page = expectDefined(graph.getPages()[0], 'page')
  root.pluginData = [
    { pluginId: 'acme', key: 'first', value: 'plain text' },
    {
      pluginId: OPEN_PENCIL_PLUGIN_ID,
      key: 'comments',
      value: '[{"id":"c1","body":"Looks good"}]'
    },
    { pluginId: 'tomadora', key: 'memory.rules', value: '{"z":1,"a":[1,2]}' },
    { pluginId: 'acme', key: 'last', value: '{ "spaced": true }' }
  ]

  const hash = computeImageHash(PNG)
  graph.images.set(hash, PNG)
  graph.images.set('legacy-key', new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0]))

  const hero = graph.createNode('FRAME', page.id, {
    name: 'Hero · Dark (v2)',
    width: 1440,
    height: 900,
    fills: [{ type: 'SOLID', color: { r: 0.1, g: 0.2, b: 0.3, a: 1 }, opacity: 1, visible: true }],
    pluginData: [{ pluginId: 'shader', key: 'settings', value: '{"speed":2,"colors":["#fff"]}' }]
  })
  graph.createNode('TEXT', hero.id, {
    name: 'Title',
    y: 24.5,
    width: 300,
    height: 40,
    text: 'Héllo — world',
    derivedTextHeight: 40
  })
  graph.createNode('RECTANGLE', hero.id, {
    name: 'Photo',
    width: 2,
    height: 1,
    fills: [
      {
        type: 'IMAGE',
        imageHash: hash,
        imageScaleMode: 'FILL',
        opacity: 1,
        visible: true
      } as SceneNode['fills'][number]
    ]
  })
  const big = new Uint8Array(4096).map((_, index) => index % 251)
  graph.createNode('VECTOR', hero.id, {
    name: 'Path',
    width: 100,
    height: 50,
    maxWidth: Infinity,
    fillGeometry: [
      {
        windingRule: 'NONZERO',
        commandsBlob: geometryBlob([
          [GeometryCommand.MOVE, 0, 0],
          [GeometryCommand.LINE, 100, 0.1],
          [GeometryCommand.CUBIC, 1, 2, 3, 4, 5, 6.000001],
          [GeometryCommand.QUAD, -1.5, 1e-7, 3, 4],
          [GeometryCommand.CLOSE]
        ]),
        styleID: 0
      },
      {
        windingRule: 'EVENODD',
        commandsBlob: geometryBlob([[GeometryCommand.MOVE, Number.NaN, 0]]),
        styleID: 0
      },
      { windingRule: 'NONZERO', commandsBlob: big, styleID: 0 }
    ]
  } as Partial<SceneNode>)

  const section = graph.createNode('SECTION', page.id, { name: 'Flows', x: 2000 })
  graph.createNode('FRAME', section.id, { name: 'Sign in', width: 375, height: 812 })
  graph.createNode('FRAME', section.id, { name: 'sign IN', width: 375, height: 812 })

  const component = graph.createNode('COMPONENT', page.id, {
    name: 'Chip',
    x: 3000,
    width: 80,
    height: 24
  })
  graph.createNode('RECTANGLE', component.id, { name: 'Shape', width: 80, height: 24 })
  const instance = expectDefined(
    graph.createInstance(component.id, hero.id, { name: 'Chip', x: 20, y: 140 }),
    'instance'
  )
  instance.instanceOverrides.self.set('opacity', 0.5)
  graph.createNode('CONNECTOR', page.id, { name: 'Arrow' })
  graph.createNode('ELLIPSE', page.id, { name: 'Loose dot', opacity: 0.25, rotation: 45 })

  const source = graph.createNode('RECTANGLE', page.id, { name: 'Imported', visible: false })
  source.source = {
    ...source.source,
    format: 'fig',
    id: '9:9',
    orderKey: '!',
    fig: {
      ...source.source.fig,
      rawNodeFields: {
        $file: 'not a reference',
        bigint: 12n,
        map: new Map<unknown, unknown>([[1, 'one']]),
        set: new Set(['a']),
        bytes: big.slice(0, 2000)
      }
    }
  }

  // Two layers whose ids clean to the same file name on the same page.
  const renamed = (node: SceneNode, id: string) => {
    graph.nodes.delete(node.id)
    page.childIds = page.childIds.map((child) => (child === node.id ? id : child))
    node.id = id
    graph.nodes.set(id, node)
  }
  renamed(graph.createNode('FRAME', page.id, { name: 'Twin' }), '7:7')
  renamed(graph.createNode('FRAME', page.id, { name: 'twin' }), '7-7')

  // A child listed under two parents, one the document lacks, and a layer outside the tree.
  const shared = graph.createNode('RECTANGLE', component.id, { name: 'Shared' })
  hero.childIds = [...hero.childIds, shared.id, 'gone:1']
  const loose = graph.createNode('FRAME', page.id, { name: 'Detached' })
  graph.createNode('TEXT', loose.id, { name: 'Detached child', text: 'still here' })
  page.childIds = page.childIds.filter((id) => id !== loose.id)

  const internal = graph.addPage('Styles')
  internal.internalOnly = true
  graph.createNode('RECTANGLE', internal.id, { name: 'Fill/Brand', sharedStyleType: 'FILL' })
  graph.addPage('Page 1')

  const colors = graph.createCollection('Colors')
  const dark = expectDefined(graph.createMode(colors.id, 'Dark'), 'dark mode')
  const brand = graph.createVariable('brand', 'COLOR', colors.id, { r: 1, g: 0.5, b: 0, a: 1 })
  brand.valuesByMode[dark] = { r: 0.5, g: 0.25, b: 0, a: 1 }
  const accent = graph.createVariable('accent', 'COLOR', colors.id, { aliasId: brand.id })
  accent.description = 'Points at brand'
  const spacing = graph.createCollection('Spacing')
  graph.createVariable('gap', 'FLOAT', spacing.id, 8)
  graph.addVariable({
    ...structuredClone(brand),
    id: 'stray:1',
    name: 'stray',
    collectionId: 'nowhere'
  })
  return graph
}

/**
 * The golden document: a page with a card frame (a button, its label and an icon path), a
 * section with a screen, an image and a colour variable with two modes. Small enough to read.
 */
export function cardGraph(): SceneGraph {
  const graph = fixedGraph()
  const page = expectDefined(graph.getPages()[0], 'page')
  page.name = 'Checkout'
  const colors = graph.createCollection('Brand')
  const dark = expectDefined(graph.createMode(colors.id, 'Dark'), 'dark mode')
  const primary = graph.createVariable('primary', 'COLOR', colors.id, {
    r: 1,
    g: 0.39,
    b: 0.28,
    a: 1
  })
  primary.valuesByMode[dark] = { r: 0.8, g: 0.2, b: 0.15, a: 1 }
  const card = graph.createNode('FRAME', page.id, {
    name: 'Card',
    width: 320,
    height: 200,
    cornerRadius: 16,
    fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 }, opacity: 1, visible: true }]
  })
  graph.createNode('RECTANGLE', card.id, {
    name: 'Button',
    x: 24,
    y: 136,
    width: 120,
    height: 40,
    cornerRadius: 8,
    fills: [{ type: 'SOLID', color: { r: 1, g: 0.39, b: 0.28, a: 1 }, opacity: 1, visible: true }],
    boundVariables: { fills: primary.id }
  })
  graph.createNode('TEXT', card.id, {
    name: 'Label',
    x: 40,
    y: 146,
    width: 88,
    height: 20,
    text: 'Pay now',
    fontSize: 14
  })
  graph.createNode('VECTOR', card.id, {
    name: 'Check',
    x: 272,
    y: 24,
    width: 24,
    height: 24,
    fillGeometry: [
      {
        windingRule: 'NONZERO',
        commandsBlob: geometryBlob([
          [GeometryCommand.MOVE, 4, 12],
          [GeometryCommand.LINE, 10, 18],
          [GeometryCommand.LINE, 20, 6],
          [GeometryCommand.CLOSE]
        ]),
        styleID: 0
      }
    ]
  } as Partial<SceneNode>)
  const hash = computeImageHash(PNG)
  graph.images.set(hash, PNG)
  graph.createNode('RECTANGLE', card.id, {
    name: 'Logo',
    x: 24,
    y: 24,
    width: 2,
    height: 1,
    fills: [
      {
        type: 'IMAGE',
        imageHash: hash,
        imageScaleMode: 'FILL',
        opacity: 1,
        visible: true
      } as SceneNode['fills'][number]
    ]
  })
  const flows = graph.createNode('SECTION', page.id, {
    name: 'Flows',
    x: 400,
    width: 500,
    height: 900
  })
  graph.createNode('FRAME', flows.id, { name: 'Receipt', x: 40, y: 40, width: 375, height: 812 })
  return graph
}
