import 'fake-indexeddb/auto'
import { afterEach, describe, expect, test } from 'bun:test'

import * as Y from 'yjs'

import { decodeNodeFromYjs, syncEncodedNodeToYMap } from '@open-pencil/collab'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import {
  DESIGN_JSX_ELEMENTS,
  DESIGN_JSX_HELPERS,
  transformDesignJSXProgram
} from '@open-pencil/design-jsx'
import {
  SCRIPT_PARAMS_MAX as MCP_SCRIPT_PARAMS_MAX,
  SCRIPT_SOURCE_MAX as MCP_SCRIPT_SOURCE_MAX,
  SCRIPT_TOOLS
} from '@open-pencil/mcp/tools'
import { expectDefined } from '@open-pencil/test-support/assert'

import {
  resolveDesignJSXValidationLimits,
  type DesignJSXSandboxResult
} from '@/app/code/sandbox/types'
import { validateDesignJSXOutput } from '@/app/code/sandbox/validate'
import { runDesignJSX } from '@/app/code/sandbox/worker/run'
import { setActiveEditorStore } from '@/app/editor/active-store'
import { createEditorStore } from '@/app/editor/session/create'
import { createScriptHandlers } from '@/app/forevector/script/agents'
import {
  newScriptLayer,
  paramRows,
  paramsFromRows,
  paramsPrelude,
  paramsProblem,
  parseParamValue,
  readScriptLayer,
  SCRIPT_KEY,
  SCRIPT_PLUGIN_ID,
  scriptLayerOf,
  withoutScriptLayer,
  withScriptLayer
} from '@/app/forevector/script/model'
import {
  createScriptLayer,
  removeScript,
  runScriptLayer,
  type ScriptEvaluator
} from '@/app/forevector/script/run'
import { SCRIPT_PARAMS_MAX, SCRIPT_SOURCE_MAX } from '@/app/forevector/script/schema'

const ADA = { name: 'Ada', kind: 'person' } as const
const AT = new Date('2026-12-04T10:00:00.000Z')

/**
 * The sandbox's own steps without its frame and worker, which bun has none of: transform, the
 * worker's run, then the host's checks, as `evaluateDesignJSX` takes them.
 */
const evaluate: ScriptEvaluator = (source, prelude) => {
  const limits = resolveDesignJSXValidationLimits({})
  const program = transformDesignJSXProgram(source)
  const ran = runDesignJSX({
    id: 'test',
    code: `${prelude}${program.code}`,
    elements: Object.fromEntries(
      DESIGN_JSX_ELEMENTS.map(({ name, runtimeType }) => [name, runtimeType])
    ),
    helpers: DESIGN_JSX_HELPERS.map(({ name }) => name),
    limits
  })
  if (!ran.ok) return Promise.resolve<DesignJSXSandboxResult>({ ok: false, error: ran.error })
  const roots = validateDesignJSXOutput(ran.value, limits, ran.collections)
  return Promise.resolve({
    ok: true,
    roots,
    collections: ran.collections,
    lineOffset: program.lineOffset
  })
}

const GRID = `const cards = Array.from({ length: params.count }, (_, i) => i + 1)
return (
  <Frame name="Grid" w="hug" h="hug" flex="row" gap={8}>
    {cards.map((n) => <Frame name={\`Card \${n}\`} w={40} h={40} bg={params.color} />)}
  </Frame>
)`

const stores: ReturnType<typeof createEditorStore>[] = []
afterEach(() => {
  for (const store of stores.splice(0)) store.dispose()
})

function openDocument() {
  const store = createEditorStore()
  stores.push(store)
  setActiveEditorStore(store)
  return store
}

function frame(store: ReturnType<typeof openDocument>, name = 'Host') {
  return store.graph.createNode('FRAME', store.state.currentPageId, {
    name,
    x: 100,
    y: 50,
    width: 320,
    height: 200
  })
}

function cardNames(store: ReturnType<typeof openDocument>, frameId: string): string[] {
  const grid = store.graph.getChildren(frameId)[0]
  return grid ? store.graph.getChildren(grid.id).map((node) => node.name) : []
}

describe('the record', () => {
  test('reads back what was written, and ignores entries that do not read', () => {
    const script = newScriptLayer('<Frame />', { count: 3, color: '#ff0000', on: true })
    const entries = withScriptLayer([{ pluginId: 'other', key: 'x', value: '1' }], script)
    expect(entries).toContainEqual(expect.objectContaining({ pluginId: 'tomadora', key: 'script' }))
    expect(readScriptLayer(entries)).toEqual(script)
    expect(withoutScriptLayer(entries)).toEqual([{ pluginId: 'other', key: 'x', value: '1' }])

    const bad = (value: string) => [{ pluginId: SCRIPT_PLUGIN_ID, key: SCRIPT_KEY, value }]
    expect(readScriptLayer(bad('not json'))).toBeNull()
    expect(
      readScriptLayer(bad('{"v":2,"language":"design-jsx","source":"x","params":{}}'))
    ).toBeNull()
    expect(
      readScriptLayer(bad('{"v":1,"language":"design-jsx","source":"x","params":{"1a":1}}'))
    ).toBeNull()
    expect(readScriptLayer(undefined)).toBeNull()
  })

  test('params are names a script can write, with plain values', () => {
    expect(paramsProblem({ count: 3, label: 'Hi', on: false })).toBeNull()
    expect(paramsProblem({ 'not a name': 1 })).not.toBeNull()
    expect(paramsProblem({ nested: { a: 1 } })).not.toBeNull()
    expect(paramsProblem({ n: Number.NaN })).not.toBeNull()
    expect(
      paramsProblem(Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`p${i}`, i])))
    ).not.toBeNull()
    expect(parseParamValue('12')).toBe(12)
    expect(parseParamValue('true')).toBe(true)
    expect(parseParamValue('#fff')).toBe('#fff')
    expect(paramsPrelude({ text: 'two\nlines' })).not.toContain('\n')
  })

  test('the values editor’s rows read back as the values they show', () => {
    const rows = paramRows({ count: 3, color: '#333', on: true })
    expect(rows).toEqual([
      { name: 'count', value: '3' },
      { name: 'color', value: '#333' },
      { name: 'on', value: 'true' }
    ])
    expect(paramsFromRows([...rows, { name: ' ', value: 'skipped' }])).toEqual({
      ok: true,
      params: { count: 3, color: '#333', on: true }
    })
    expect(paramsFromRows([{ name: '1st', value: '' }])).toEqual({
      ok: false,
      problem: 'name',
      name: '1st'
    })
    expect(paramsFromRows([...rows, { name: 'count', value: '4' }])).toMatchObject({
      ok: false,
      problem: 'duplicate'
    })
  })
})

describe('running', () => {
  test('Run again rebuilds the frame’s children from its params, as one undo step', async () => {
    const store = openDocument()
    const host = frame(store)
    const first = await runScriptLayer(store, host.id, {
      by: ADA,
      label: 'Run script',
      change: { source: GRID, params: { count: 2, color: '#ff0000' } },
      evaluate,
      now: AT
    })
    expect(first.ok).toBe(true)
    expect(cardNames(store, host.id)).toEqual(['Card 1', 'Card 2'])
    const kept = expectDefined(scriptLayerOf(store.graph, host.id))
    expect(kept.script).toMatchObject({ params: { count: 2 }, ranAt: AT.toISOString(), ranBy: ADA })

    store.select([host.id])
    const again = await runScriptLayer(store, host.id, {
      by: ADA,
      label: 'Run script',
      change: { params: { count: 4, color: '#00ff00' } },
      evaluate
    })
    expect([...store.state.selectedIds]).toEqual([host.id])
    expect(again.ok).toBe(true)
    expect(cardNames(store, host.id)).toEqual(['Card 1', 'Card 2', 'Card 3', 'Card 4'])
    expect(store.graph.getChildren(host.id)).toHaveLength(1)
    // The frame keeps its own place and name.
    expect(store.graph.getNode(host.id)).toMatchObject({ name: 'Host', x: 100, y: 50 })

    store.undoAction()
    expect(cardNames(store, host.id)).toEqual(['Card 1', 'Card 2'])
    expect(scriptLayerOf(store.graph, host.id)?.script.params).toEqual({
      count: 2,
      color: '#ff0000'
    })
    // Taking the run back leaves the frame selected, as the person had it.
    expect([...store.state.selectedIds]).toEqual([host.id])
  })

  test('a script that fails changes nothing and says why', async () => {
    const store = openDocument()
    const host = frame(store)
    await runScriptLayer(store, host.id, {
      by: ADA,
      label: 'Run script',
      change: { source: GRID, params: { count: 1, color: '#000000' } },
      evaluate
    })
    const failed = await runScriptLayer(store, host.id, {
      by: ADA,
      label: 'Run script',
      change: { source: 'return <Frame>{params.missing.value}</Frame>' },
      evaluate
    })
    expect(failed).toEqual({ ok: false, error: expect.stringContaining('undefined') })
    expect(cardNames(store, host.id)).toEqual(['Card 1'])
    expect(scriptLayerOf(store.graph, host.id)?.script.source).toBe(GRID)
  })

  test('only a frame, in a document this tab may edit, runs a script', async () => {
    const store = openDocument()
    const text = store.graph.createNode('TEXT', store.state.currentPageId, { name: 'Label' })
    const options = { by: ADA, label: 'Run script', change: { source: '<Frame />' }, evaluate }
    expect(await runScriptLayer(store, text.id, options)).toEqual({
      ok: false,
      error: 'Only a frame can be a script layer.'
    })
    const host = frame(store)
    expect(await runScriptLayer(store, host.id, { ...options, change: {} })).toEqual({
      ok: false,
      error: 'The frame has no script to run.'
    })
    store.state.hostRestrictions = { ...store.state.hostRestrictions, readOnly: true }
    expect(await runScriptLayer(store, host.id, options)).toEqual({
      ok: false,
      error: 'This document is read only here.'
    })
  })

  test('Keep as script layer puts a frame in place of the preview and selects it', async () => {
    const store = openDocument()
    const preview = store.graph.createNode('FRAME', store.state.currentPageId, {
      name: 'Preview',
      x: 40,
      y: 60
    })
    const made = await createScriptLayer(store, {
      source: GRID,
      params: { count: 3, color: '#333333' },
      replaceIds: [preview.id],
      by: ADA,
      label: 'Keep as script layer',
      evaluate
    })
    if (!made.ok) throw new Error(made.error)
    expect(store.graph.getNode(preview.id)).toBeUndefined()
    expect(store.graph.getNode(made.frameId)).toMatchObject({ x: 40, y: 60, type: 'FRAME' })
    expect(cardNames(store, made.frameId)).toEqual(['Card 1', 'Card 2', 'Card 3'])
    expect([...store.state.selectedIds]).toEqual([made.frameId])

    expect(removeScript(store, made.frameId, 'Remove script')).toBe(true)
    expect(scriptLayerOf(store.graph, made.frameId)).toBeNull()
    expect(cardNames(store, made.frameId)).toHaveLength(3)
  })

  test('layers under different parents are not kept as one script layer', async () => {
    const store = openDocument()
    const host = frame(store)
    const inside = store.graph.createNode('RECTANGLE', host.id, { name: 'Inside' })
    const outside = store.graph.createNode('RECTANGLE', store.state.currentPageId, {
      name: 'Outside'
    })
    const made = await createScriptLayer(store, {
      source: GRID,
      params: { count: 1, color: '#333333' },
      replaceIds: [inside.id, outside.id],
      by: ADA,
      label: 'Keep as script layer',
      evaluate
    })
    expect(made.ok).toBe(false)
    expect(store.graph.getNode(inside.id)).toBeDefined()
    expect(store.graph.getNode(outside.id)).toBeDefined()
  })
})

describe('where the script goes', () => {
  async function scripted() {
    const store = openDocument()
    const host = frame(store)
    await runScriptLayer(store, host.id, {
      by: ADA,
      label: 'Run script',
      change: { source: GRID, params: { count: 2, color: '#123456' } },
      evaluate,
      now: AT
    })
    return { store, host }
  }

  test('a .fig save keeps it', async () => {
    const { store, host } = await scripted()
    const restored = await parseFigFile((await exportFigFile(store.graph)).buffer as ArrayBuffer)
    const node = [...restored.getAllNodes()].find((candidate) => candidate.name === 'Host')
    expect(readScriptLayer(node?.pluginData)).toEqual(scriptLayerOf(store.graph, host.id)?.script)
  })

  test('a copy, a duplicate and a room keep it', async () => {
    const { store, host } = await scripted()
    const script = scriptLayerOf(store.graph, host.id)?.script
    store.select([host.id])
    store.duplicateSelected()
    const copy = [...store.state.selectedIds][0]
    expect(copy).not.toBe(host.id)
    expect(scriptLayerOf(store.graph, copy ?? '')?.script).toEqual(script)

    const room = new Y.Doc().getMap<unknown>('node')
    syncEncodedNodeToYMap(expectDefined(store.graph.getNode(host.id)), room)
    const peer = decodeNodeFromYjs(room)
    expect(readScriptLayer(peer.pluginData)).toEqual(script)
  })
})

describe('agents', () => {
  function target(store: ReturnType<typeof openDocument>) {
    return {
      store,
      documentId: 'tab-1',
      documentName: 'Landing',
      pageId: store.state.currentPageId,
      pageName: 'Page 1'
    }
  }
  const agent = { session: 's1', kind: 'mcp', client: 'codex' }

  test('set_script makes a frame a script layer and runs it; get_script reads it back', async () => {
    const store = openDocument()
    const host = frame(store)
    const handlers = createScriptHandlers(evaluate)
    const set = (await handlers.set_script(target(store), {
      node_id: host.id,
      source: GRID,
      params: { count: 3, color: '#ff0000' },
      agent
    })) as { result: { params: unknown; ran_by: string; children: string[] } }
    expect(set.result).toMatchObject({ params: { count: 3, color: '#ff0000' }, ran_by: 'Codex' })
    expect(cardNames(store, host.id)).toHaveLength(3)
    expect(store.undo.undoLabel).toBe('Agent: set_script')

    const read = (await handlers.get_script(target(store), { node_id: host.id })) as {
      result: { source: string }
    }
    expect(read.result.source).toBe(GRID)
    const listed = (await handlers.get_script(target(store), {})) as {
      result: { scripts: { node_id: string; source?: string }[] }
    }
    expect(listed.result.scripts).toEqual([
      expect.objectContaining({ node_id: host.id, name: 'Host' })
    ])
    expect(listed.result.scripts[0]?.source).toBeUndefined()
  })

  test('run_script keeps the values it was given; run: false only saves', async () => {
    const store = openDocument()
    const host = frame(store)
    const handlers = createScriptHandlers(evaluate)
    await handlers.set_script(target(store), {
      node_id: host.id,
      source: GRID,
      params: { count: 1, color: '#ff0000' },
      run: false
    })
    expect(store.graph.getChildren(host.id)).toHaveLength(0)
    expect(scriptLayerOf(store.graph, host.id)?.script.params).toEqual({
      count: 1,
      color: '#ff0000'
    })

    await handlers.run_script(target(store), { node_id: host.id, params: { count: 5 }, agent })
    expect(cardNames(store, host.id)).toHaveLength(5)
    expect(scriptLayerOf(store.graph, host.id)?.script.params).toEqual({
      count: 5,
      color: '#ff0000'
    })
  })

  test('a frame without a script needs one; a failing script is an error', async () => {
    const store = openDocument()
    const host = frame(store)
    const handlers = createScriptHandlers(evaluate)
    expect(() => handlers.run_script(target(store), { node_id: host.id })).toThrow(
      'not a script layer'
    )
    await expect(handlers.set_script(target(store), { node_id: host.id })).rejects.toThrow(
      'pass source'
    )
    await expect(
      handlers.set_script(target(store), { node_id: host.id, source: 'return params.nope.x' })
    ).rejects.toThrow()
  })

  test('the app keeps the limits the MCP tools advertise', () => {
    expect(SCRIPT_SOURCE_MAX).toBe(MCP_SCRIPT_SOURCE_MAX)
    expect(SCRIPT_PARAMS_MAX).toBe(MCP_SCRIPT_PARAMS_MAX)
    expect(SCRIPT_TOOLS.map((tool) => tool.name)).toEqual(
      Object.keys(createScriptHandlers(evaluate))
    )
  })
})
