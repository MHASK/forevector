import { describe, expect, test } from 'bun:test'

import { unzipSync } from 'fflate'

import { decodeTomadoraFolder, encodeTomadoraFolder } from '@open-pencil/core/io'
import { exportFigFile } from '@open-pencil/core/io/formats/fig'
import { parseFigBuffer } from '@open-pencil/fig'
import type { SceneGraph } from '@open-pencil/scene-graph'
import { createDefaultNode } from '@open-pencil/scene-graph/node-defaults'

import { snapshotDocument } from '@/app/forevector/versions/engine/snapshot'
import { buildWelcomeGraph } from '@/app/forevector/welcome/build'
import { welcomeCopy } from '@/app/forevector/welcome/copy'

import {
  addCard,
  addColorVariable,
  addComponent,
  addFillStyle,
  makeDoc
} from '../versions/engine/fixtures'

const encoder = new TextEncoder()

async function readBack(graph: SceneGraph): Promise<SceneGraph> {
  const files = new Map(
    encodeTomadoraFolder(graph).map((file) => [
      file.path,
      typeof file.data === 'string' ? encoder.encode(file.data) : file.data
    ])
  )
  return (await decodeTomadoraFolder(async (path) => files.get(path) ?? null)).graph
}

/**
 * The `.fig` the document saves as, by archive entry: byte for byte, but for the time of export
 * in `meta.json`, which differs between any two saves.
 */
async function figEntries(graph: SceneGraph): Promise<Record<string, unknown>> {
  const entries: Record<string, unknown> = {}
  for (const [name, bytes] of Object.entries(unzipSync(await exportFigFile(graph)))) {
    if (name !== 'meta.json') entries[name] = bytes
    else {
      const meta: unknown = JSON.parse(new TextDecoder().decode(bytes))
      entries[name] = { ...(meta as object), exported_at: null }
    }
  }
  return entries
}

/**
 * `graph` with each field a layer holds as `undefined` given its default, as any read of a saved
 * document gives it: the design-JSX renderer leaves `textDirection` and `layoutDirection` unset,
 * which a `.fig` leaves out where it writes the default `AUTO`.
 */
function withDefaults(graph: SceneGraph): SceneGraph {
  for (const node of graph.nodes.values()) {
    const defaults = createDefaultNode(() => node.id, node.type)
    for (const [key, value] of Object.entries(defaults)) {
      if (Reflect.get(node, key) === undefined && value !== undefined) Reflect.set(node, key, value)
    }
  }
  return graph
}

/** A plugin data value as the data it holds, so the order its JSON lists keys in drops out. */
function pluginValue(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value) as unknown
  } catch {
    return value
  }
}

/**
 * The `.fig` the document saves as, decoded: its records with each field compared by value, the
 * order of an object's keys aside. The folder writes a record's keys (`boundVariables`) sorted,
 * and a `.fig` lists them in the order they were added.
 */
async function figContent(graph: SceneGraph): Promise<unknown> {
  const parsed = parseFigBuffer((await exportFigFile(graph)).slice().buffer)
  const nodeChanges = parsed.nodeChanges.map((change) => ({
    ...change,
    pluginData: change.pluginData?.map((entry) => ({ ...entry, value: pluginValue(entry.value) })),
    variableConsumptionMap: undefined,
    parameterConsumptionMap: undefined,
    consumption: [change.variableConsumptionMap, change.parameterConsumptionMap].map((map) =>
      map?.entries?.toSorted((a, b) =>
        String(a.variableField).localeCompare(String(b.variableField))
      )
    )
  }))
  // `meta.json` holds the time of export, which differs between any two saves.
  return { ...parsed, metaJSON: undefined, nodeChanges }
}

/** The versions engine's view of a document, which a merge and a diff read. */
function snapshotOf(graph: SceneGraph) {
  return { ...snapshotDocument(graph), takenAt: 0 }
}

describe('.tomadora folder in the app', () => {
  test('the welcome file reads back as the same snapshot and the same .fig', async () => {
    const { graph } = await buildWelcomeGraph(welcomeCopy())
    const encodeStart = performance.now()
    const files = encodeTomadoraFolder(graph)
    const encodeMs = performance.now() - encodeStart
    const decodeStart = performance.now()
    const read = await readBack(graph)
    const roundTripMs = performance.now() - decodeStart
    console.debug(
      `welcome: ${graph.nodes.size} layers, ${files.length} files, encode ${encodeMs.toFixed(1)} ms, read back ${roundTripMs.toFixed(1)} ms`
    )
    expect(snapshotOf(read)).toEqual(snapshotOf(graph))
    expect(await figContent(read)).toEqual(await figContent(withDefaults(graph)))
  })

  test('an edited document with styles, variables and components reads back the same', async () => {
    const doc = makeDoc()
    const { frame } = addCard(doc)
    addCard(doc, 'Pricing', 600)
    addFillStyle(doc.graph, 'Brand/Primary')
    const { variable, collection } = addColorVariable(doc.graph, 'brand')
    const dark = doc.graph.createMode(collection.id, 'Dark')
    if (dark) variable.valuesByMode[dark] = { r: 0.2, g: 0.2, b: 0.2, a: 1 }
    doc.graph.createVariable('brand alias', 'COLOR', collection.id, { aliasId: variable.id })
    const { instance } = addComponent(doc.graph, doc.pageId, frame.id)
    instance.instanceOverrides.self.set('opacity', 0.4)
    doc.graph.addPage('Second')

    const read = await readBack(doc.graph)
    expect(snapshotOf(read)).toEqual(snapshotOf(doc.graph))
    expect(await figEntries(read)).toEqual(await figEntries(doc.graph))
  })
})
