/**
 * Forevector: script layers ("code on canvas"). A frame keeps the Design JSX that builds its
 * children and the values that script reads (`params`), so anyone, or any agent, can change a
 * value and run it again. The record is one plugin-data entry on the frame (`./schema.ts`), under
 * the plugin id design memory uses, so it goes wherever the frame goes: a `.fig` save, a copy, a
 * duplicate, a room. A record that does not read is ignored, since files are anyone's to edit.
 */
import * as v from 'valibot'

import type { PluginDataEntry, SceneGraph, SceneNode } from '@open-pencil/scene-graph'

import { MEMORY_PLUGIN_ID } from '@/app/forevector/memory/model'

import {
  SCRIPT_PARAM_NAME,
  SCRIPT_PARAMS_MAX,
  scriptLayerSchema,
  scriptParamsSchema
} from './schema'

export type ScriptLayer = v.InferOutput<typeof scriptLayerSchema>
export type ScriptParams = ScriptLayer['params']
export type ScriptParamValue = ScriptParams[string]

/** The plugin id a script is kept under, beside design memory's entries. */
export const SCRIPT_PLUGIN_ID = MEMORY_PLUGIN_ID
/** The plugin-data key of a frame's script. */
export const SCRIPT_KEY = 'script'

function isScriptEntry(entry: PluginDataEntry): boolean {
  return entry.pluginId === SCRIPT_PLUGIN_ID && entry.key === SCRIPT_KEY
}

/** The script a layer's plugin data holds, or null for none or one that does not read. */
export function readScriptLayer(
  entries: readonly PluginDataEntry[] | undefined
): ScriptLayer | null {
  const value = entries?.find(isScriptEntry)?.value
  if (value === undefined) return null
  const parsed = v.safeParse(v.pipe(v.string(), v.parseJson(), scriptLayerSchema), value)
  return parsed.success ? parsed.output : null
}

/** Entries with `script` as the layer's script, replacing any it had. */
export function withScriptLayer(
  entries: readonly PluginDataEntry[],
  script: ScriptLayer
): PluginDataEntry[] {
  const checked = v.parse(scriptLayerSchema, script)
  return [
    ...entries.filter((entry) => !isScriptEntry(entry)),
    { pluginId: SCRIPT_PLUGIN_ID, key: SCRIPT_KEY, value: JSON.stringify(checked) }
  ]
}

/** Entries without a script, as a frame that is no longer a script layer keeps. */
export function withoutScriptLayer(entries: readonly PluginDataEntry[]): PluginDataEntry[] {
  return entries.filter((entry) => !isScriptEntry(entry))
}

/** Only a frame holds a script: its children are what the script builds. */
export function canHoldScript(node: SceneNode | undefined): node is SceneNode {
  return node?.type === 'FRAME'
}

/** The frame `nodeId` names and its script, or null when it is no script layer. */
export function scriptLayerOf(
  graph: SceneGraph,
  nodeId: string
): { node: SceneNode; script: ScriptLayer } | null {
  const node = graph.getNode(nodeId)
  if (!canHoldScript(node)) return null
  const script = readScriptLayer(node.pluginData)
  return script ? { node, script } : null
}

/** A new script record for `source`, reading `params`. */
export function newScriptLayer(source: string, params: ScriptParams = {}): ScriptLayer {
  return { v: 1, language: 'design-jsx', source, params }
}

/** Why `params` cannot be kept, or null when they can: a bad name, a bad value, too many. */
export function paramsProblem(params: unknown): string | null {
  const parsed = v.safeParse(scriptParamsSchema, params)
  return parsed.success ? null : v.summarize(parsed.issues)
}

/**
 * The statement a run puts before the script, on its first line so every line of the script
 * keeps its number: `params` as a frozen object of the script's values.
 */
export function paramsPrelude(params: ScriptParams): string {
  // JSON escapes line breaks inside strings, so the statement stays on one line.
  return `const params = Object.freeze(${JSON.stringify(params)});`
}

/**
 * A text field's value as the param it stands for: `true` and `false` as booleans, a number as a
 * number, anything else as text. A value meant as text that reads as a number is written in
 * quotes in the script instead.
 */
export function parseParamValue(text: string): ScriptParamValue {
  const trimmed = text.trim()
  if (trimmed === 'true') return true
  if (trimmed === 'false') return false
  if (trimmed !== '' && Number.isFinite(Number(trimmed))) return Number(trimmed)
  return text
}

/** One row of the values editor: a name and the text of its value. */
export interface ParamRow {
  name: string
  value: string
}

/** The rows a record's values show as, in the order they were written. */
export function paramRows(params: ScriptParams): ParamRow[] {
  return Object.entries(params).map(([name, value]) => ({ name, value: String(value) }))
}

/**
 * The values the rows stand for, or the row that cannot be kept: a name that is no JS name, or one
 * written twice. Rows left without a name are skipped.
 */
export function paramsFromRows(
  rows: readonly ParamRow[]
):
  | { ok: true; params: ScriptParams }
  | { ok: false; problem: 'name' | 'duplicate' | 'count'; name: string } {
  const params: ScriptParams = {}
  for (const row of rows) {
    const name = row.name.trim()
    if (!name) continue
    if (!SCRIPT_PARAM_NAME.test(name)) return { ok: false, problem: 'name', name }
    if (Object.hasOwn(params, name)) return { ok: false, problem: 'duplicate', name }
    params[name] = parseParamValue(row.value)
  }
  if (Object.keys(params).length > SCRIPT_PARAMS_MAX) {
    return { ok: false, problem: 'count', name: '' }
  }
  return { ok: true, params }
}
