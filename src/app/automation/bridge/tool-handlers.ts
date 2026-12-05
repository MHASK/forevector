import type { FigmaAPI } from '@onnich/core/figma-api'
import {
  ALL_TOOLS,
  registerComponentCatalog,
  isToolExposed,
  toolChangesDocument
} from '@onnich/core/tools'
import type { JSONObject } from '@onnich/std/json'

import { agentReplyRun } from '@/app/ai/reply/run'
import { runEditorTool, type ReplyCall } from '@/app/ai/tools/runner'
import {
  agentFinished,
  agentHandleOf,
  agentStarted,
  agentViewOf,
  readAgentSession,
  touchedNodeIds,
  withSubagent,
  type AgentSession
} from '@/app/automation/agents'
import { limitToSelection } from '@/app/automation/bridge/selection-scope'
import type { AutomationTarget } from '@/app/automation/bridge/target'
import { openAgentCall } from '@/app/forevector/teammates/agent-calls'
import { useLibraryService } from '@/app/libraries'
import type { AgentView } from '@/app/presence/agent-view'

type FigmaFactory = (
  store: AutomationTarget['store'],
  pageId?: string,
  signal?: AbortSignal,
  view?: AgentView
) => FigmaAPI

export function createAutomationToolHandler(makeFigma: FigmaFactory) {
  return async function handleTool(
    target: AutomationTarget,
    args: unknown,
    signal?: AbortSignal
  ): Promise<unknown> {
    const toolName = (args as { name?: string }).name
    const requestedArgs = (args as { args?: Record<string, unknown> }).args ?? {}
    if (!toolName) throw new Error('Missing "name" in args')
    // An MCP server that shares only the selection marks its calls, and they stay inside it.
    const toolArgs =
      (args as { scope?: unknown }).scope === 'selection'
        ? limitToSelection(target.store, toolName, requestedArgs)
        : requestedArgs

    // A call from an MCP session shows as that session's agent, or for a call of a coding agent's
    // subagent as the subagent's, working where the call works.
    const read = readAgentSession((args as { agent?: unknown }).agent)
    const session = read && withSubagent(read)
    const reply = session ? agentStarted(target.store, session, target.pageId) : 0
    // The session's agent pages, selects, and scrolls in a view of its own.
    const view = session ? (agentViewOf(target.store, session) ?? undefined) : undefined
    // Frames other agents hold stay theirs, its edits carry its name, and what it
    // edits it holds (`forevector/teammates/agent-calls.ts`).
    const handle = session ? agentHandleOf(target.store, session) : null
    const call = openAgentCall(target.store, handle, toolName, toolArgs, () =>
      makeFigma(target.store, target.pageId, signal, view)
    )
    let response: { result: unknown; edited: boolean }
    try {
      response = call.asComment
        ? await runComment(target, toolName, call.args, signal, view)
        : await runTool(target, toolName, call.args, session, signal, view, call.source)
    } catch (error) {
      call.finish({ edited: false, nodeIds: [] })
      throw error
    }
    const nodeIds = touchedNodeIds(target.store, call.args, response.result)
    call.finish({ edited: response.edited, nodeIds })
    if (session) {
      agentFinished(target.store, session, {
        reply,
        pageId: view?.pageId ?? target.pageId,
        nodeIds,
        edited: response.edited
      })
    }
    return { ok: true, result: response.result }
  }

  /**
   * An ACP chat's call during its reply belongs to the reply, as the built-in chat's calls do,
   * so the reply can revert it and the transcript marks it under the agent's own call id.
   */
  function replyOf(target: AutomationTarget, session: AgentSession | null): ReplyCall | null {
    if (session?.kind !== 'acp' || !session.call) return null
    const run = agentReplyRun(target.store, session.chat)
    return run ? { run, toolCallId: session.call } : null
  }

  /**
   * A comment by the agent of someone who may only comment, written into the
   * document's comments as the Comment tool writes that person's, past the edit history a
   * read-only tab refuses (`forevector/teammates/agent-calls.ts`).
   */
  async function runComment(
    target: AutomationTarget,
    toolName: string,
    toolArgs: Record<string, unknown>,
    signal?: AbortSignal,
    view?: AgentView
  ): Promise<{ result: unknown; edited: boolean }> {
    const def = ALL_TOOLS.find((t) => t.name === toolName && isToolExposed(t, 'mcp'))
    if (!def) throw new Error(`Unknown tool: ${toolName}`)
    const figma = makeFigma(target.store, target.pageId, signal, view)
    return { result: await def.execute(figma, toolArgs), edited: false }
  }

  async function runTool(
    target: AutomationTarget,
    toolName: string,
    toolArgs: Record<string, unknown>,
    session: AgentSession | null,
    signal?: AbortSignal,
    view?: AgentView,
    source?: string
  ): Promise<{ result: unknown; edited: boolean }> {
    const def = ALL_TOOLS.find((t) => t.name === toolName && isToolExposed(t, 'mcp'))
    if (!def) throw new Error(`Unknown tool: ${toolName}`)
    const store = target.store
    const libraryService = useLibraryService()
    libraryService.bindEditor(store)
    registerComponentCatalog(store.graph, libraryService)
    const figma = makeFigma(store, target.pageId, signal, view)
    const result = await runEditorTool({
      store,
      figma,
      def,
      args: toolArgs,
      reply: replyOf(target, session),
      signal,
      view,
      // Its undo step carries its name, "Claude Code: render".
      source
    })
    if (def.mutates) {
      store.requestRender()
      store.flashNodes(extractNodeIds(result))
    }
    // Moving its own view, as zoom_to_fit does, is no edit.
    return { result, edited: toolChangesDocument(def) }
  }
}

function extractNodeIds(result: unknown): string[] {
  if (!result || typeof result !== 'object') return []
  const obj = result as JSONObject
  if (typeof obj.deleted === 'string') return []
  const ids: string[] = []
  if (typeof obj.id === 'string') ids.push(obj.id)
  if (Array.isArray(obj.results)) {
    for (const item of obj.results) {
      if (item && typeof item === 'object' && typeof (item as JSONObject).id === 'string')
        ids.push((item as JSONObject).id as string)
    }
  }
  return ids
}
