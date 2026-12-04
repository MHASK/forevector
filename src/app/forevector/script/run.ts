/**
 * Forevector: running a script layer (`./model.ts`). The script runs in the Code panel's sandbox
 * (`src/app/code/sandbox/evaluate.ts`: an opaque-origin frame and a worker with no network, a
 * time limit and output limits), with its values as `params`; what it renders replaces the
 * frame's children, inside the frame, which keeps its own place, size, name and look. Writing the
 * record and rebuilding the children is one undo step, waiting its turn with agents' edits.
 */
import { renderRoots } from '@open-pencil/core/design-jsx'
import { findPageId } from '@open-pencil/core/io'
import type { TreeNode } from '@open-pencil/design-jsx'
import { Fragment } from '@open-pencil/design-jsx/jsx-runtime'
import type { Vector } from '@open-pencil/scene-graph/primitives'
import { errorMessage } from '@open-pencil/std/errors'

import { executeWithDocumentUndo } from '@/app/automation/execution/editor'
import { convertDesignJSXRoots } from '@/app/code/sandbox/convert'
import type { DesignJSXSandboxResult } from '@/app/code/sandbox/types'
import type { EditorStore } from '@/app/editor/active-store'
import type { MemoryAuthor } from '@/app/forevector/memory/model'

import {
  canHoldScript,
  newScriptLayer,
  paramsPrelude,
  paramsProblem,
  readScriptLayer,
  withoutScriptLayer,
  withScriptLayer,
  type ScriptLayer,
  type ScriptParams
} from './model'
import { runInSandbox } from './sandbox'

/** Runs a script with the statement that sets its `params` before it. */
export type ScriptEvaluator = (source: string, prelude: string) => Promise<DesignJSXSandboxResult>

const sandboxEvaluator: ScriptEvaluator = runInSandbox

/** The name a new script layer's frame takes. */
export const SCRIPT_LAYER_NAME = 'Script layer'

/** What a run changes in the record before it runs: the script, its values, or both. */
export interface ScriptChange {
  source?: string
  /** Replaces the values the script reads. */
  params?: ScriptParams
}

interface ScriptRunContext {
  /** Who runs it, kept on the record. */
  by: MemoryAuthor
  /** The undo step's label. */
  label: string
  /** The sandbox; tests give their own. */
  evaluate?: ScriptEvaluator
  signal?: AbortSignal
  now?: Date
}

export interface RunScriptOptions extends ScriptRunContext {
  change?: ScriptChange
}

export type ScriptRunResult =
  | { ok: true; frameId: string; script: ScriptLayer; childIds: string[] }
  | { ok: false; error: string }

type Rendered = { ok: true; roots: TreeNode[] } | { ok: false; error: string }

/** The roots a script renders, checked and converted, or why it renders none. */
async function renderedRoots(script: ScriptLayer, evaluate: ScriptEvaluator): Promise<Rendered> {
  const evaluated = await evaluate(script.source, paramsPrelude(script.params))
  if (!evaluated.ok) return evaluated
  try {
    const roots = convertDesignJSXRoots(
      evaluated.roots,
      evaluated.lineOffset,
      evaluated.collections
    )
    return { ok: true, roots }
  } catch (error) {
    return { ok: false, error: errorMessage(error) }
  }
}

/**
 * Inside an edit: replaces the frame's children with `roots` and keeps `script` on it. Code that
 * places a root keeps it there; the rest start at the frame's corner.
 */
async function rebuild(
  store: EditorStore,
  frameId: string,
  script: ScriptLayer,
  roots: TreeNode[]
): Promise<string[]> {
  const frame = store.graph.getNode(frameId)
  if (!frame) throw new Error(`Layer ${frameId} was deleted before its script ran.`)
  for (const id of frame.childIds.slice()) store.graph.deleteNode(id)
  const positions = roots.map((root) => ({
    x: 'x' in root.props ? undefined : 0,
    y: 'y' in root.props ? undefined : 0
  }))
  const results = await renderRoots(store.graph, Fragment({ children: roots }), {
    parentId: frameId,
    positions
  })
  store.graph.updateNode(frameId, { pluginData: withScriptLayer(frame.pluginData, script) })
  return results.map(({ id }) => id)
}

/** The record a run keeps: `source` and `params`, run by `by` at `now`. */
function ranScript(
  current: ScriptLayer | null,
  source: string,
  params: ScriptParams,
  { by, now = new Date() }: ScriptRunContext
): ScriptLayer {
  return {
    ...(current ?? newScriptLayer(source)),
    source,
    params,
    ranAt: now.toISOString(),
    ranBy: by
  }
}

/** Why the record cannot run: no script, or values that cannot be kept. */
function recordProblem(source: string | undefined, params: unknown): string | null {
  if (!source?.trim()) return 'The frame has no script to run.'
  const badParams = paramsProblem(params)
  return badParams ? `Invalid params: ${badParams}` : null
}

/** Why the frame `frameId` names cannot run a script here, or null when it can. */
export function scriptRunProblem(store: EditorStore, frameId: string): string | null {
  if (store.state.hostRestrictions.readOnly) return 'This document is read only here.'
  const node = store.graph.getNode(frameId)
  if (!node) return `Layer ${frameId} not found.`
  if (!canHoldScript(node)) return 'Only a frame can be a script layer.'
  if (node.locked) return 'Unlock the frame before running its script.'
  return null
}

/**
 * Runs `run` as one undo step, after the document's other agent and script edits, as an agent's
 * script runs. Undo and redo bring back the selection each side had, so taking a run back keeps
 * the frame selected rather than clearing what the person had chosen.
 */
function recordScriptEdit<T>(
  store: EditorStore,
  pageId: string,
  label: string,
  run: () => Promise<T>,
  signal?: AbortSignal
): Promise<T> {
  return executeWithDocumentUndo(store, pageId, label, run, signal, { restoresSelection: true })
}

/**
 * Runs the script of the frame `frameId` names, after applying `change` to its record; a frame
 * with no script yet takes `change.source` as its first. On success the record says who ran it
 * when, and the frame holds what the script rendered, and nothing else.
 */
export async function runScriptLayer(
  store: EditorStore,
  frameId: string,
  options: RunScriptOptions
): Promise<ScriptRunResult> {
  const { label, change = {}, evaluate = sandboxEvaluator, signal } = options
  const problem = scriptRunProblem(store, frameId)
  if (problem) return { ok: false, error: problem }
  const current = readScriptLayer(store.graph.getNode(frameId)?.pluginData)
  const source = change.source ?? current?.source
  const params = change.params ?? current?.params ?? {}
  const bad = recordProblem(source, params)
  if (bad || source === undefined) return { ok: false, error: bad ?? '' }
  const script = ranScript(current, source, params, options)
  const rendered = await renderedRoots(script, evaluate)
  if (!rendered.ok) return rendered
  signal?.throwIfAborted()
  const pageId = findPageId(store.graph, frameId) ?? store.state.currentPageId
  try {
    const childIds = await recordScriptEdit(
      store,
      pageId,
      label,
      () => rebuild(store, frameId, script, rendered.roots),
      signal
    )
    store.requestRender()
    return { ok: true, frameId, script, childIds }
  } catch (error) {
    signal?.throwIfAborted()
    return { ok: false, error: errorMessage(error) }
  }
}

export interface CreateScriptOptions extends ScriptRunContext {
  source: string
  params?: ScriptParams
  /** Layers the new script layer takes the place of, all in one parent, such as a preview's. */
  replaceIds?: readonly string[]
  /** Where it goes without layers to replace, on the current page. */
  at?: Vector
}

/** Where a new script layer goes: in place of the first layer it replaces, else at `at`. */
function placement(
  store: EditorStore,
  replaceIds: readonly string[],
  at: Vector | undefined
): { parentId: string; index: number; x: number; y: number } {
  const replaced = replaceIds.flatMap((id) => store.graph.getNode(id) ?? [])
  const first = replaced.at(0)
  const parentId = first?.parentId ?? store.state.currentPageId
  const index = first ? (store.graph.getNode(parentId)?.childIds.indexOf(first.id) ?? -1) : -1
  if (replaced.length === 0) {
    const point = at ?? store.viewportCanvasCenter()
    return { parentId, index, x: Math.round(point.x), y: Math.round(point.y) }
  }
  let x = Infinity
  let y = Infinity
  for (const node of replaced) {
    x = Math.min(x, node.x)
    y = Math.min(y, node.y)
  }
  return { parentId, index, x, y }
}

/**
 * Makes a new script layer from `source`: a frame that hugs what the script renders, in place of
 * `replaceIds` when given, as one undo step. Selects it, as the person who made it expects.
 */
export async function createScriptLayer(
  store: EditorStore,
  options: CreateScriptOptions
): Promise<ScriptRunResult> {
  const { source, params = {}, replaceIds = [], at, label, signal } = options
  if (store.state.hostRestrictions.readOnly) {
    return { ok: false, error: 'This document is read only here.' }
  }
  const bad = recordProblem(source, params)
  if (bad) return { ok: false, error: bad }
  const parents = new Set(replaceIds.map((id) => store.graph.getNode(id)?.parentId))
  if (parents.size > 1) {
    return {
      ok: false,
      error: 'Select layers with the same parent to keep them as a script layer.'
    }
  }
  const script = ranScript(null, source, params, options)
  const rendered = await renderedRoots(script, options.evaluate ?? sandboxEvaluator)
  if (!rendered.ok) return rendered
  signal?.throwIfAborted()
  const place = placement(store, replaceIds, at)
  const pageId = findPageId(store.graph, place.parentId) ?? store.state.currentPageId
  try {
    const made = await recordScriptEdit(
      store,
      pageId,
      label,
      async () => {
        const frame = store.graph.createNode('FRAME', place.parentId, {
          name: SCRIPT_LAYER_NAME,
          x: place.x,
          y: place.y,
          fills: [],
          clipsContent: false,
          layoutMode: 'VERTICAL',
          primaryAxisSizing: 'HUG',
          counterAxisSizing: 'HUG',
          itemSpacing: 0
        })
        if (place.index >= 0) store.graph.insertChildAt(frame.id, place.parentId, place.index)
        for (const id of replaceIds) store.graph.deleteNode(id)
        const childIds = await rebuild(store, frame.id, script, rendered.roots)
        store.select([frame.id])
        return { frameId: frame.id, childIds }
      },
      signal
    )
    store.requestRender()
    return { ok: true, script, ...made }
  } catch (error) {
    signal?.throwIfAborted()
    return { ok: false, error: errorMessage(error) }
  }
}

/** Stops the frame `frameId` names being a script layer; its children stay as they are. */
export function removeScript(store: EditorStore, frameId: string, label: string): boolean {
  if (store.state.hostRestrictions.readOnly) return false
  const frame = store.graph.getNode(frameId)
  if (!frame || !readScriptLayer(frame.pluginData)) return false
  store.recordEdit({ label }, () => {
    store.graph.updateNode(frameId, { pluginData: withoutScriptLayer(frame.pluginData) })
  })
  return true
}
