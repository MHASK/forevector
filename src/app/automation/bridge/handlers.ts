import { omit } from 'es-toolkit'

import type { FigmaAPI } from '@onnich/core/figma-api'
import { isRecord, type UnknownRecord } from '@onnich/std/records'

import { agentChatStore } from '@/app/ai/reply/run'
import {
  agentChosenPage,
  agentSessionOpened,
  endAgentSession,
  readAgentSession,
  sessionAlive,
  withSubagent
} from '@/app/automation/agents'
import {
  agentTabOpening,
  handleActivateDocument,
  handleGetSettings,
  handleListRecentFiles,
  handleRedo,
  handleUndo,
  handleUpdateSettings
} from '@/app/automation/bridge/app-handlers'
import { createAutomationEvalHandler } from '@/app/automation/bridge/eval-handler'
import { handleExport, handleExportJSX } from '@/app/automation/bridge/export-handlers'
import { createFileHandlers, type AutomationFiles } from '@/app/automation/bridge/file-handlers'
import { handleRPCFallback } from '@/app/automation/bridge/rpc-handler'
import { handleSelection } from '@/app/automation/bridge/selection-handler'
import {
  forgetSessionDocument,
  listAutomationDocuments,
  prepareAutomationTarget,
  rememberSessionDocument,
  resolveAutomationTarget,
  responseWithTarget,
  stripAutomationTargetArgs,
  type AutomationTarget,
  withSessionDocument
} from '@/app/automation/bridge/target'
import { createAutomationToolHandler } from '@/app/automation/bridge/tool-handlers'
import { createWorkHandler } from '@/app/automation/bridge/work-handlers'
import type { EditorStore } from '@/app/editor/active-store'
import { handleImportHTML } from '@/app/forevector/automation/html'
import { handleGetDesignMemory, handleSuggestDesignRule } from '@/app/forevector/memory/agents'
import { createScriptHandlers } from '@/app/forevector/script/agents'
import { createSkillHandlers } from '@/app/forevector/skills/agents'
import {
  handleClaimFrames,
  handleGetCollaborators,
  handleGetMentions,
  handleGetRoomMessages,
  handlePeekRoomMessages,
  handleReleaseFrames,
  handleReplyRoomMessage
} from '@/app/forevector/teammates/commands'
import { roleRefusal } from '@/app/forevector/teammates/role'
import {
  branchOfTab,
  describeBranchOf,
  listBranchesOf
} from '@/app/forevector/versions/agents/branch-target'
import { refuseOffBranch } from '@/app/forevector/versions/agents/pin'
import { readTabLinesWith } from '@/app/forevector/versions/agents/tab-line'
import type { AgentView } from '@/app/presence/agent-view'

type FigmaFactory = (
  store: EditorStore,
  pageId?: string,
  signal?: AbortSignal,
  view?: AgentView
) => FigmaAPI

/** Runs a command; `signal` aborts once the caller stops waiting, as an MCP timeout does. */
type CommandHandler = (
  target: AutomationTarget,
  args: unknown,
  signal?: AbortSignal
) => Promise<unknown>

export function createAutomationCommandHandlers(makeFigma: FigmaFactory, files?: AutomationFiles) {
  const handleEval = createAutomationEvalHandler(makeFigma)
  const handleTool = createAutomationToolHandler(makeFigma)
  const { handleSaveFile, handleCloseFile, handleNewDocument, handleOpenFile } =
    createFileHandlers(files)
  // Home's work tools, which act on no document (`work-handlers.ts`).
  const handleWork = createWorkHandler()
  // Every result names the line its tab is on, main or a branch (`tab-line.ts`).
  readTabLinesWith(branchOfTab)

  const commandHandlers: Partial<Record<string, CommandHandler>> = {
    eval: handleEval,
    tool: handleTool,
    export: handleExport,
    export_jsx: handleExportJSX,
    selection: handleSelection,
    save_document: handleSaveFile,
    close_document: handleCloseFile,
    activate_document: handleActivateDocument,
    undo: handleUndo,
    redo: handleRedo,
    // An agent's HTML as editable layers (`src/app/forevector/automation/html.ts`).
    import_html: handleImportHTML,
    // Which line the document is on, read only; agents never merge (`branch-target.ts`).
    get_branch: (target) => Promise.resolve({ ok: true, result: describeBranchOf(target.store) }),
    list_branches: (target) => Promise.resolve({ ok: true, result: listBranchesOf(target.store) }),
    // The design memory, read, and rules agents suggest to it (`memory/agents.ts`).
    get_design_memory: handleGetDesignMemory,
    suggest_design_rule: handleSuggestDesignRule,
    // Who else is in the room, frames agents hold, and comments addressed to an agent
    // (`src/app/forevector/teammates/commands.ts`).
    get_collaborators: handleGetCollaborators,
    claim_frames: handleClaimFrames,
    release_frames: handleReleaseFrames,
    get_mentions: handleGetMentions,
    // Prompts from the room's shared agent session, and its answers (`room-agent/`).
    get_room_messages: handleGetRoomMessages,
    reply_room_message: handleReplyRoomMessage,
    peek_room_messages: handlePeekRoomMessages,
    // Script layers, read, written and run again (`src/app/forevector/script/agents.ts`).
    ...createScriptHandlers(),
    // Skills for outside agents' prompts (`src/app/forevector/skills/agents.ts`).
    ...createSkillHandlers()
  }

  /** Runs a command on a resolved document page, loading the page first if it was never shown. */
  async function handleTargetCommand(
    target: AutomationTarget,
    command: string,
    args: UnknownRecord,
    signal?: AbortSignal
  ): Promise<unknown> {
    await prepareAutomationTarget(target, signal)
    // An agent acts with its owner's role in the room (`forevector/teammates/role.ts`).
    const refusal = roleRefusal(target.store, command, args)
    if (refusal) throw new Error(refusal)
    const handler = commandHandlers[command]
    const result = handler
      ? await handler(target, args, signal)
      : await handleRPCFallback(target, command, args)
    return responseWithTarget(result, target)
  }

  async function handleRequest(
    store: EditorStore,
    command: string,
    args: unknown,
    signal?: AbortSignal
  ): Promise<unknown> {
    if (command === 'list_documents') {
      return { ok: true, result: { documents: listAutomationDocuments(store) } }
    }
    if (command === 'list_recent_documents') return handleListRecentFiles()
    if (command === 'work') return handleWork(args)
    if (command === 'agent_session_opened') {
      agentSessionOpened(args)
      return { ok: true, result: null }
    }
    if (command === 'agent_session_alive') {
      // A client's bridge beating (`sessionAlive`); one that stops has crashed or was killed.
      const session = readAgentSession(isRecord(args) ? args.agent : undefined)
      if (session) sessionAlive(session.session)
      return { ok: true, result: null }
    }
    if (command === 'agent_session_closed') {
      const session = isRecord(args) ? args.session : undefined
      if (typeof session === 'string') {
        // Only the server's word ends the session's document: a dropped connection may come
        // back with the same session, which must keep working where it did.
        forgetSessionDocument(session)
        endAgentSession(session)
      }
      return { ok: true, result: null }
    }
    if (command === 'get_settings') return handleGetSettings()
    if (command === 'update_settings') return handleUpdateSettings(args)

    const rawArgs = isRecord(args) ? args : {}
    const session = sessionOf(rawArgs)
    if (command === 'open_document' || command === 'create_document') {
      // An agent's document opens behind the one the person is in (`app-handlers.ts`).
      const open = agentTabOpening(rawArgs)
      const response =
        command === 'open_document'
          ? await handleOpenFile(rawArgs, open)
          : await handleNewDocument(rawArgs, open)
      rememberSessionDocument(session, response.target)
      return response
    }

    const target = resolveAgentTarget(store, rawArgs)
    // A graph command such as `tree` reads the page it was asked for from its own arguments.
    const commandArgs = commandHandlers[command]
      ? stripAutomationTargetArgs(rawArgs)
      : omit(rawArgs, ['document_id'])
    // Activate_document needs to know whether a page was named (`app-handlers.ts`).
    if (command === 'activate_document' && rawArgs.page_id !== undefined) {
      commandArgs.page_id = rawArgs.page_id
    }
    return handleTargetCommand(target, command, commandArgs, signal)
  }

  return { handleRequest, handleTargetCommand }
}

/**
 * The session whose last document a call that names none goes to: any but an app chat's agent,
 * which has its chat's document instead.
 */
function sessionOf(args: UnknownRecord): string | undefined {
  const agent = readAgentSession(args.agent)
  return agent?.chat === undefined ? agent?.session : undefined
}

/**
 * The document and page a call works on: the one it names; else an app chat's document for the
 * chat's agent, or the document any other session last worked on, so it stays there when
 * another tab comes to the front; else the active one.
 */
function resolveAgentTarget(store: EditorStore, args: UnknownRecord): AutomationTarget {
  // Once an app chat is gone, a late call from its agent must name a document rather than land
  // in whatever tab is in front.
  const chat = readAgentSession(args.agent)?.chat
  const chatStore = agentChatStore(chat)
  const namesDocument = typeof args.document_id === 'string' && args.document_id.length > 0
  if (chat !== undefined && !chatStore && !namesDocument) {
    throw new Error(
      'The chat this agent works for is closed. Pass document_id from list_documents to work on an open document.'
    )
  }
  const session = sessionOf(args)
  const target = onAgentPage(
    resolveAutomationTarget(chatStore ?? store, withSessionDocument(session, args)),
    args
  )
  // An agent on a task's branch reaches that branch's document only.
  const offBranch = refuseOffBranch({ chatStore, session }, target.store)
  if (offBranch) throw new Error(offBranch)
  rememberSessionDocument(session, target)
  return target
}

/**
 * A call that names no page goes to the page its agent switched to there, rather than
 * the person's, which the agent never moves; until it switches, it works where the person looks.
 */
function onAgentPage(target: AutomationTarget, args: UnknownRecord): AutomationTarget {
  const agent = readAgentSession(args.agent)
  const named = typeof args.page_id === 'string' && args.page_id.length > 0
  if (named || !agent) return target
  const pageId = agentChosenPage(target.store, withSubagent(agent))
  const page = pageId ? target.store.graph.getNode(pageId) : undefined
  return page ? { ...target, pageId: page.id, pageName: page.name } : target
}
