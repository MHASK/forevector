import type { FigmaAPI } from '@open-pencil/core/figma-api'
import { compileScript } from '@open-pencil/core/tools'
import { isRecord } from '@open-pencil/std/records'

import { agentViewOf, readAgentSession, withSubagent } from '@/app/automation/agents'
import type { AutomationTarget } from '@/app/automation/bridge/target'
import { automationUndoLabel, executeWithDocumentUndo } from '@/app/automation/execution/editor'
import { callViewStart, settleAgentView, type AgentView } from '@/app/presence/agent-view'

type FigmaFactory = (
  store: AutomationTarget['store'],
  pageId?: string,
  signal?: AbortSignal,
  view?: AgentView
) => FigmaAPI

/**
 * Forevector: the view of the agent whose session sent the script, once it is at work in the
 * document, which the script's page switches, selections and scrolling move. Without one they
 * stay the script's own; the person's view never moves.
 */
function scriptAgentView(target: AutomationTarget, args: unknown): AgentView | undefined {
  const read = isRecord(args) ? readAgentSession(args.agent) : null
  return (read && agentViewOf(target.store, withSubagent(read))) ?? undefined
}

export function createAutomationEvalHandler(makeFigma: FigmaFactory) {
  return async function handleEval(
    target: AutomationTarget,
    args: unknown,
    signal?: AbortSignal
  ): Promise<unknown> {
    const code = (args as { code?: string }).code
    if (!code) throw new Error('Missing "code" in args')
    const view = scriptAgentView(target, args)
    const figma = makeFigma(target.store, target.pageId, signal, view)
    const viewStart = callViewStart(figma)
    const run = compileScript(code)
    let result: unknown
    try {
      result = await executeWithDocumentUndo(
        target.store,
        target.pageId,
        automationUndoLabel('eval'),
        () => run(figma),
        signal
      )
    } finally {
      if (view) settleAgentView(view, figma, viewStart)
    }
    target.store.requestRender()
    return { ok: true, result: result ?? null }
  }
}
