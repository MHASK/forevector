/**
 * Forevector: script layers as agents use them over MCP (`packages/mcp/src/tool/script/`).
 * `get_script` reads a frame's script and values, or lists the page's script layers;
 * `set_script` writes them, making a frame a script layer, and runs it unless told not to;
 * `run_script` runs it again, with any values given kept. A run goes through the same sandbox
 * and undo step as the person's Run again, attributed to the agent.
 */
import * as v from 'valibot'

import {
  agentFinished,
  agentStarted,
  readAgentSession,
  withSubagent
} from '@/app/automation/agents'
import type { AutomationTarget } from '@/app/automation/bridge/target'
import { automationUndoLabel } from '@/app/automation/execution/editor'
import type { EditorStore } from '@/app/editor/active-store'
import { APP_AGENT_NAME } from '@/app/forevector/memory/agents'
import { agentAuthor } from '@/app/forevector/memory/author'

import {
  newScriptLayer,
  readScriptLayer,
  scriptLayerOf,
  withScriptLayer,
  type ScriptLayer
} from './model'
import { runScriptLayer, type ScriptEvaluator, type ScriptRunResult } from './run'
import { SCRIPT_SOURCE_MAX, scriptParamsSchema } from './schema'

const nodeIdSchema = v.pipe(v.string(), v.minLength(1), v.maxLength(64))

const getArgsSchema = v.object({
  node_id: v.optional(nodeIdSchema),
  agent: v.optional(v.unknown())
})

const setArgsSchema = v.object({
  node_id: nodeIdSchema,
  source: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(SCRIPT_SOURCE_MAX))),
  params: v.optional(scriptParamsSchema),
  run: v.optional(v.boolean(), true),
  agent: v.optional(v.unknown())
})

const runArgsSchema = v.object({
  node_id: nodeIdSchema,
  params: v.optional(scriptParamsSchema),
  agent: v.optional(v.unknown())
})

/** A script layer as agents read it. */
function scriptForAgents(store: EditorStore, nodeId: string, script: ScriptLayer) {
  const node = store.graph.getNode(nodeId)
  return {
    node_id: nodeId,
    name: node?.name ?? '',
    language: script.language,
    source: script.source,
    params: script.params,
    ran_at: script.ranAt ?? null,
    ran_by: script.ranBy?.name ?? null,
    children: node?.childIds ?? []
  }
}

function invalid(tool: string, issues: v.BaseIssue<unknown>[]): Error {
  return new Error(`Invalid ${tool} arguments: ${v.summarize(issues as [v.BaseIssue<unknown>])}`)
}

/** `get_script`: one frame's script, or every script layer on the target page. */
export function handleGetScript(target: AutomationTarget, args: unknown): Promise<unknown> {
  const parsed = v.safeParse(getArgsSchema, args ?? {})
  if (!parsed.success) throw invalid('get_script', parsed.issues)
  const { store } = target
  const nodeId = parsed.output.node_id
  if (nodeId) {
    const layer = scriptLayerOf(store.graph, nodeId)
    if (!layer) throw new Error(`Layer ${nodeId} is not a script layer.`)
    return Promise.resolve({ ok: true, result: scriptForAgents(store, nodeId, layer.script) })
  }
  const scripts: ReturnType<typeof scriptForAgents>[] = []
  const visit = (id: string) => {
    const node = store.graph.getNode(id)
    if (!node) return
    const script = node.type === 'FRAME' ? readScriptLayer(node.pluginData) : null
    if (script) scripts.push(scriptForAgents(store, id, script))
    for (const child of node.childIds) visit(child)
  }
  for (const id of store.graph.getNode(target.pageId)?.childIds ?? []) visit(id)
  return Promise.resolve({
    ok: true,
    result: { scripts: scripts.map(({ source: _source, ...rest }) => rest) }
  })
}

/** Runs a script layer for an agent, showing it at work on the page meanwhile. */
async function runForAgent(
  target: AutomationTarget,
  nodeId: string,
  agentArg: unknown,
  run: (by: ReturnType<typeof agentAuthor>) => Promise<ScriptRunResult>
): Promise<unknown> {
  const { store } = target
  const read = readAgentSession(agentArg)
  const session = read && withSubagent(read)
  const reply = session ? agentStarted(store, session, target.pageId) : 0
  let result: ScriptRunResult = { ok: false, error: 'The script did not run.' }
  try {
    result = await run(agentAuthor(read?.client, APP_AGENT_NAME))
  } finally {
    if (session) {
      agentFinished(store, session, {
        reply,
        pageId: target.pageId,
        nodeIds: result.ok ? [nodeId] : [],
        edited: result.ok
      })
    }
  }
  if (!result.ok) throw new Error(result.error)
  return { ok: true, result: scriptForAgents(store, nodeId, result.script) }
}

/** The handlers, over `evaluate`, the sandbox unless a test gives its own. */
export function createScriptHandlers(evaluate?: ScriptEvaluator) {
  /** `set_script`: writes the script and values, and runs them unless `run` is false. */
  async function handleSetScript(
    target: AutomationTarget,
    args: unknown,
    signal?: AbortSignal
  ): Promise<unknown> {
    const parsed = v.safeParse(setArgsSchema, args ?? {})
    if (!parsed.success) throw invalid('set_script', parsed.issues)
    const { node_id: nodeId, source, params, run, agent } = parsed.output
    const { store } = target
    const current = readScriptLayer(store.graph.getNode(nodeId)?.pluginData)
    if (!current && source === undefined) {
      throw new Error(`Layer ${nodeId} has no script yet; pass source to make it a script layer.`)
    }
    if (!run) {
      if (store.state.hostRestrictions.readOnly) throw new Error('This document is read only here.')
      const node = store.graph.getNode(nodeId)
      if (node?.type !== 'FRAME') throw new Error('Only a frame can be a script layer.')
      const base = current ?? newScriptLayer(source ?? '')
      const next: ScriptLayer = {
        ...base,
        source: source ?? base.source,
        params: params ?? base.params
      }
      store.recordEdit({ label: automationUndoLabel('set_script') }, () => {
        store.graph.updateNode(nodeId, { pluginData: withScriptLayer(node.pluginData, next) })
      })
      return { ok: true, result: scriptForAgents(store, nodeId, next) }
    }
    return runForAgent(target, nodeId, agent, (by) =>
      runScriptLayer(store, nodeId, {
        by,
        label: automationUndoLabel('set_script'),
        change: { source, params },
        evaluate,
        signal
      })
    )
  }

  /** `run_script`: runs the script again, keeping any values given over the saved ones. */
  function handleRunScript(
    target: AutomationTarget,
    args: unknown,
    signal?: AbortSignal
  ): Promise<unknown> {
    const parsed = v.safeParse(runArgsSchema, args ?? {})
    if (!parsed.success) throw invalid('run_script', parsed.issues)
    const { node_id: nodeId, params, agent } = parsed.output
    const { store } = target
    const current = scriptLayerOf(store.graph, nodeId)
    if (!current) throw new Error(`Layer ${nodeId} is not a script layer.`)
    return runForAgent(target, nodeId, agent, (by) =>
      runScriptLayer(store, nodeId, {
        by,
        label: automationUndoLabel('run_script'),
        change: params ? { params: { ...current.script.params, ...params } } : {},
        evaluate,
        signal
      })
    )
  }

  return { get_script: handleGetScript, set_script: handleSetScript, run_script: handleRunScript }
}
