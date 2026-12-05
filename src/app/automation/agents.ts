import * as v from 'valibot'

import { AGENT_SESSION_HEARTBEAT_MS, AGENT_SESSION_SILENT_MS } from '@onnich/collab/automation'
import { colorToHex } from '@onnich/scene-graph/color'
import { createDeferred } from '@onnich/std/async'
import { isRecord } from '@onnich/std/records'

import type { EditorStore } from '@/app/editor/active-store'
import { agentNamesIn, outsideAgentName } from '@/app/forevector/automation/agent-names'
import { agentDisplayName } from '@/app/forevector/teammates/label'
import { roomAgentBack, roomAgentLeft } from '@/app/forevector/teammates/room-agent/share'
import { createAgentView, type AgentView } from '@/app/presence/agent-view'
import {
  addAgent,
  agentPlacement,
  localAgentColor,
  presenceOf,
  renameAgent,
  type AgentHandle
} from '@/app/presence/registry'
import { MAX_NAME_LENGTH } from '@/app/presence/schema'

/** After this long without a tool call, a session's agent rests and leaves the canvas. */
export const MCP_AGENT_IDLE_MS = 20_000
/** A session that never says goodbye, such as one whose client crashed, is dropped after this. */
export const MCP_AGENT_GONE_MS = 10 * 60_000
/**
 * How long a session's agents stay after the connection its calls came over closed,
 * as when another window takes the MCP server and this one takes it back: their presence, frames
 * and shared-session place wait for the session to call again (`sessionDisconnected`).
 */
export const SESSION_GRACE_MS = 30_000
/**
 * How long a session that says it is alive (`sessionAlive`) may go quiet before its program
 * counts as gone, as a crashed or killed client's does; its agents then leave (`lose`).
 */
export const SESSION_SILENT_MS = AGENT_SESSION_SILENT_MS
/**
 * How late a timer may fire before it counts as the app having been busy, rather than the session
 * quiet.
 */
const LATE_TIMER_MS = 1_000
const MAX_SESSION_ID = 128
/** Argument and result fields that name the layers a tool works on. */
const NODE_ID_FIELDS = ['id', 'ids', 'node_id', 'node_ids', 'parent_id', 'root_id', 'target_id']
const NODE_LIST_FIELDS = ['results', 'selection', 'nodes']

const agentSessionSchema = v.object({
  session: v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_SESSION_ID)),
  kind: v.picklist(['mcp', 'acp', 'harness']),
  client: v.fallback(
    v.optional(v.pipe(v.string(), v.trim(), v.maxLength(MAX_NAME_LENGTH))),
    undefined
  ),
  /** The app chat whose agent made the call, and the call's id in that chat. */
  chat: v.fallback(v.optional(v.pipe(v.string(), v.regex(/^[0-9a-f]{16,64}$/))), undefined),
  call: v.fallback(v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(128))), undefined)
})

/**
 * The MCP session a tool call came from, as the MCP server forwards it, and for a call made by a
 * subagent of an app chat's agent, that subagent (`withSubagent`).
 */
export type AgentSession = v.InferOutput<typeof agentSessionSchema> & {
  /** The ACP session of the subagent that made the call; the MCP server never sends it. */
  subagent?: string
}

export function readAgentSession(value: unknown): AgentSession | null {
  const result = v.safeParse(agentSessionSchema, value)
  return result.success ? result.output : null
}

interface SessionAgent {
  session: string
  /** The app chat whose agent this shows, when it is an ACP chat's; see `restAgents`. */
  chat: string | undefined
  store: EditorStore
  /** The ACP session of the subagent this agent shows, or undefined for the session's own agent. */
  subagent: string | undefined
  handle: AgentHandle
  /** The page it chose, what it selected, and its own pan and zoom; never the person's. */
  view: AgentView
  kind: AgentSession['kind']
  /**
   * Which reply its tool calls belong to, drawn from `replyTokens` and renewed when its chat's reply
   * ends, so a call from an earlier reply, or from an agent this one replaced, is ignored.
   */
  replies: number
  /** An outside agent changed the document since its last commit (`commitStretch`). */
  edited?: boolean
  /** The program the session runs, "claude-code", to know it again (`adoptAgent`). */
  client: string | undefined
  /** Set while its connection is gone, until it calls again or the grace runs out. */
  graceTimer?: ReturnType<typeof setTimeout>
  idleTimer?: ReturnType<typeof setTimeout>
  goneTimer?: ReturnType<typeof setTimeout>
  /**
   * Set once its program went quiet (`lose`): it is out of the room, and waits under its name for
   * the program to come back (`adoptAgent`) until the timer runs out.
   */
  lost?: { name: string; program: string | undefined; timer: ReturnType<typeof setTimeout> }
}

/**
 * Each session's agents: its own in every document it works in, and one for each of its
 * subagents in every document they work in; tool calls name their document.
 */
const sessionAgents = new Set<SessionAgent>()

/** When each session that beats (`sessionAlive`) counts as gone, unless it beats again. */
const heartbeats = new Map<string, ReturnType<typeof setTimeout>>()

/** For each app chat, the subagent's ACP session that made each tool call its agent reported. */
const subagentCalls = new Map<string, Map<string, string>>()

/** Counts every agent's replies together, so no two agents, nor two replies, share a token. */
let replyTokens = 0

function findAgent(store: EditorStore, session: AgentSession): SessionAgent | undefined {
  for (const agent of sessionAgents) {
    if (
      agent.session === session.session &&
      agent.store === store &&
      agent.subagent === session.subagent
    ) {
      return agent
    }
  }
  return undefined
}

/**
 * An outside agent waiting out its grace in `store`, or gone with its program (`lose`), that a
 * new session of the same program takes over, as when its client's bridge restarted or the client
 * came back after a crash: the new session keeps the agent's name, and its frames and presence
 * while it still has them, and so its place in the room's shared session. Every agent here is
 * this app's person's, so the program names it, with its owner, "Claude Code · Mo".
 */
function adoptAgent(store: EditorStore, session: AgentSession): SessionAgent | undefined {
  if (session.kind !== 'mcp' || session.subagent) return undefined
  for (const agent of sessionAgents) {
    if (agent.store !== store || agent.kind !== 'mcp' || agent.subagent) continue
    if (!(agent.graceTimer || agent.lost) || agent.client !== session.client) continue
    clearTimeout(agent.graceTimer)
    agent.graceTimer = undefined
    agent.session = session.session
    return agent
  }
  return undefined
}

/** A lost agent's program called again: it is back in the room under its name, where it was. */
function revive(agent: SessionAgent): void {
  const { lost, store } = agent
  if (!lost) return
  clearTimeout(lost.timer)
  agent.lost = undefined
  const handle = addAgent(store, agent.kind, agent.client || undefined)
  renameAgent(store, handle.id, lost.name)
  if (lost.program) handle.update({ agent: lost.program })
  roomAgentBack(store, agent.handle.id, handle.id)
  agent.handle = handle
  agent.view = createAgentView(store, agent.view.pageId, (presence) => handle.update(presence))
}

function sessionAgent(store: EditorStore, session: AgentSession): SessionAgent {
  let agent = findAgent(store, session) ?? adoptAgent(store, session)
  if (agent) revive(agent)
  // Calling again ends its grace (`sessionDisconnected`).
  clearTimeout(agent?.graceTimer)
  if (agent) agent.graceTimer = undefined
  if (!agent) {
    const handle = addAgent(store, session.kind, session.client || undefined)
    // An agent from outside the app goes by its program's name, as "Claude Code".
    const outside =
      session.kind === 'mcp'
        ? outsideAgentName(session.client, agentNamesIn(store, handle.id))
        : null
    if (outside) renameAgent(store, handle.id, outside)
    // And says which program it is, which the room shows with its owner's name.
    if (outside) handle.update({ agent: outside.replace(/ \d+$/, '') })
    agent = {
      session: session.session,
      chat: session.chat,
      client: session.client,
      store,
      subagent: session.subagent,
      handle,
      // Its calls work where the person looks until it switches page itself.
      view: createAgentView(store, null, (presence) => handle.update(presence)),
      kind: session.kind,
      replies: ++replyTokens
    }
    sessionAgents.add(agent)
  }
  return agent
}

/** The session's agent in `store`, once it worked there (`forevector/teammates/`). */
export function agentHandleOf(store: EditorStore, session: AgentSession): AgentHandle | null {
  const agent = findAgent(store, session)
  return agent && !agent.lost ? agent.handle : null
}

/**
 * The session's agent in `store`, shown there from now on as at work on `pageId`, as
 * a tool call shows it; for the teammate commands, which answer for it (`forevector/teammates/`).
 */
export function ensureSessionAgent(
  store: EditorStore,
  session: AgentSession,
  pageId: string
): AgentHandle {
  agentStarted(store, session, pageId)
  return sessionAgent(store, session).handle
}

/**
 * The view of the session's agent in `store`, which its calls' page switches,
 * selections and scrolling move instead of the person's; null before its first call there.
 */
export function agentViewOf(store: EditorStore, session: AgentSession): AgentView | null {
  const agent = findAgent(store, session)
  return agent && !agent.lost ? agent.view : null
}

/** The page the session's agent switched to in `store`, while that page is still there. */
export function agentChosenPage(store: EditorStore, session: AgentSession): string | null {
  const pageId = agentViewOf(store, session)?.pageId
  return pageId && store.graph.getNode(pageId)?.type === 'CANVAS' ? pageId : null
}

/**
 * The session's agent works on `pageId` of `store` from now on, as `activate_document` asks: it
 * shows there, and its calls that name no page go there. The person's view stays where it is.
 */
export function moveAgentTo(store: EditorStore, session: AgentSession, pageId: string): void {
  const agent = sessionAgent(store, session)
  agent.handle.update({ status: 'thinking' })
  agent.view.moveTo(pageId)
  restartTimers(agent)
}

/**
 * An outside agent's stretch of edits ended, as it rests or leaves: one git commit
 * with it as co-author (`forevector/teammates/run-commit.ts`). The app's own chats commit when
 * their reply ends (`src/app/ai/reply/run.ts`).
 */
function commitStretch(agent: SessionAgent): void {
  if (agent.kind !== 'mcp' || !agent.edited) return
  agent.edited = false
  const { store } = agent
  const presence = presenceOf(store)
  const entry = presence.agents.value.find((candidate) => candidate.id === agent.handle.id)
  const name = entry ? agentDisplayName(entry, presence.ownerName.value) : agent.handle.name
  void import('@/app/forevector/teammates/run-commit').then(({ commitRun }) =>
    commitRun(store, name)
  )
}

/**
 * The agent leaves the room: its presence and the frames it held go, and a shared-session prompt
 * it was working on waits again for the session's next agent (`roomAgentLeft`), or for it, when
 * it is `returning` with its program.
 */
function leaveRoom(agent: SessionAgent, returning = false): void {
  commitStretch(agent)
  clearTimeout(agent.graceTimer)
  agent.graceTimer = undefined
  clearTimeout(agent.idleTimer)
  clearTimeout(agent.goneTimer)
  roomAgentLeft(agent.store, agent.handle.id, returning)
  agent.handle.remove()
}

function remove(agent: SessionAgent): void {
  clearTimeout(agent.lost?.timer)
  // A lost agent left the room already; its place in the shared session goes now.
  if (agent.lost) roomAgentLeft(agent.store, agent.handle.id)
  else leaveRoom(agent)
  sessionAgents.delete(agent)
}

/**
 * The agent's program went quiet without a goodbye, as a crashed client does: the agent leaves
 * the room at once, and an outside client's waits under its name for its program to come back
 * (`adoptAgent`) for as long as a quiet session's agent would have stayed.
 */
function lose(agent: SessionAgent): void {
  if (agent.lost) return
  if (agent.kind !== 'mcp' || agent.subagent) {
    remove(agent)
    return
  }
  const { store, handle } = agent
  const program = presenceOf(store).agents.value.find((entry) => entry.id === handle.id)?.agent
  const name = handle.name
  leaveRoom(agent, true)
  agent.lost = { name, program, timer: setTimeout(() => remove(agent), MCP_AGENT_GONE_MS) }
}

function rest(agent: SessionAgent): void {
  commitStretch(agent)
  agent.handle.update({ status: 'idle', cursor: undefined, selection: undefined })
}

/** A subagent is done: its agent rests, so following moves on to one still at work, and leaves. */
function leave(agent: SessionAgent): void {
  rest(agent)
  remove(agent)
}

function restartTimers(agent: SessionAgent): void {
  clearTimeout(agent.idleTimer)
  clearTimeout(agent.goneTimer)
  agent.idleTimer = setTimeout(() => rest(agent), MCP_AGENT_IDLE_MS)
  agent.goneTimer = setTimeout(() => remove(agent), MCP_AGENT_GONE_MS)
}

function collectIds(value: unknown, ids: Set<string>): void {
  if (!isRecord(value)) return
  const record = value
  for (const field of NODE_ID_FIELDS) {
    const entry = record[field]
    if (typeof entry === 'string') ids.add(entry)
    else if (Array.isArray(entry)) {
      for (const item of entry) if (typeof item === 'string') ids.add(item)
    }
  }
  for (const field of NODE_LIST_FIELDS) {
    const list = record[field]
    if (!Array.isArray(list)) continue
    for (const item of list) {
      if (isRecord(item) && typeof item.id === 'string') ids.add(item.id)
    }
  }
}

/** The layers a tool call works on: what its arguments name, then what its result names. */
export function touchedNodeIds(store: EditorStore, args: unknown, result: unknown): string[] {
  const ids = new Set<string>()
  collectIds(args, ids)
  collectIds(result, ids)
  return [...ids].filter((id) => {
    const node = store.graph.getNode(id)
    // Pages and the document root are where the agent is, not what it works on.
    return node !== undefined && node.type !== 'CANVAS' && id !== store.graph.rootId
  })
}

/**
 * A session started a tool call on `pageId`: its agent shows it is at work there. Returns the
 * reply the call belongs to, for `agentFinished`.
 */
export function agentStarted(store: EditorStore, session: AgentSession, pageId: string): number {
  const agent = sessionAgent(store, session)
  agent.handle.update({ status: 'thinking', pageId })
  restartTimers(agent)
  return agent.replies
}

/**
 * A session's tool call finished: its agent points at the layers the call read or changed, so
 * people see the context it works with, and edits show as editing.
 */
export function agentFinished(
  store: EditorStore,
  session: AgentSession,
  work: { pageId: string; nodeIds: readonly string[]; edited: boolean; reply: number }
): void {
  const agent = findAgent(store, session)
  // A call that was running when its chat's reply ended lands without bringing the agent back
  // or moving it away from what a later reply works on, and one whose subagent finished, or
  // whose program went quiet meanwhile, has no agent left to show it.
  if (!agent || agent.lost || work.reply !== agent.replies) return
  if (work.edited) agent.edited = true
  const placement = agentPlacement(store, work.nodeIds, work.pageId)
  agent.handle.update({
    status: work.edited ? 'editing' : 'thinking',
    pageId: work.pageId,
    ...placement
  })
  restartTimers(agent)
}

/**
 * The app's own ACP or Pi chat ended a reply, finished, stopped, or failed: that chat's agent
 * rests now rather than when its idle timer runs out, and its subagents leave. Only the app's
 * chats send these kinds (`src/app/integrations/mcp`), so no outside MCP client is touched.
 * An ACP chat names itself with `chat`, so a reply ending leaves other chats' agents at work;
 * a Pi chat carries no chat id, so without one every agent of the kind rests.
 */
export function restAgents(kind: Exclude<AgentSession['kind'], 'mcp'>, chat?: string): void {
  for (const agent of sessionAgents) {
    if (agent.kind !== kind || (chat !== undefined && agent.chat !== chat)) continue
    if (agent.subagent) {
      leave(agent)
      continue
    }
    clearTimeout(agent.idleTimer)
    agent.replies = ++replyTokens
    rest(agent)
  }
  // What the reply's updates said about its subagents ends with it.
  if (kind !== 'acp') return
  if (chat === undefined) subagentCalls.clear()
  else subagentCalls.delete(chat)
}

/**
 * An app chat's agent reported a tool call over ACP: the session of the subagent that made it, if
 * one did, and whether it ended (`src/app/ai/agents/acp/subagents.ts`). An ended call is forgotten.
 */
export function noteToolCall(
  chat: string,
  call: { id: string; subagent?: string; ended: boolean }
): void {
  if (call.ended) {
    subagentCalls.get(chat)?.delete(call.id)
  } else if (call.subagent) {
    const calls = subagentCalls.get(chat) ?? new Map<string, string>()
    calls.set(call.id, call.subagent)
    subagentCalls.set(chat, calls)
  }
}

/**
 * An app chat's agent says its subagent `subagent`, an ACP session, finished its work: the
 * subagent's agent leaves and the calls it made are forgotten, so a late one shows as the chat's
 * own agent. Given more work, the subagent comes back as a new agent with its next call.
 */
export function subagentFinished(chat: string, subagent: string): void {
  const calls = subagentCalls.get(chat)
  // Deleting entries while iterating a Map is safe: visited ones stay visited.
  if (calls) for (const [id, owner] of calls) if (owner === subagent) calls.delete(id)
  for (const agent of sessionAgents) {
    if (agent.chat === chat && agent.subagent === subagent) leave(agent)
  }
}

/** The agent a subagent shows as on the canvas: its presence id, callsign, and color. */
export interface SubagentAgent {
  id: string
  name: string
  /** As a hex color, such as `#3B82F6`. */
  color: string
}

/**
 * The agent the subagent working in the ACP session `subagent` shows as in the document `store`,
 * once one of its calls reached it, or null: a subagent that never touches it has none there.
 */
export function subagentAgent(store: EditorStore, subagent: string): SubagentAgent | null {
  for (const agent of sessionAgents) {
    if (agent.store !== store || agent.subagent !== subagent) continue
    const { id, name } = agent.handle
    return { id, name, color: colorToHex(localAgentColor(agent.store, id)) }
  }
  return null
}

/**
 * `session` with the subagent that made its call, when its chat's ACP updates already named it.
 * A call that reaches Onnich before its update stays with the session's own agent: a tool
 * call never waits for the update.
 */
export function withSubagent(session: AgentSession): AgentSession {
  const subagent =
    session.chat && session.call ? subagentCalls.get(session.chat)?.get(session.call) : undefined
  return subagent ? { ...session, subagent } : session
}

/** App chats waiting for their agent to open its MCP session, by chat id. */
const waitingChats = new Map<string, () => void>()

/**
 * Waits for the agent of the app chat `chat` to open its MCP session, which the server reports
 * when the agent's initialize succeeds. Start watching before the agent starts its session.
 */
export function watchChatAgent(chat: string): { connected: Promise<void>; stop: () => void } {
  const deferred = createDeferred<undefined>()
  waitingChats.set(chat, () => deferred.resolve(undefined))
  return { connected: deferred.promise, stop: () => waitingChats.delete(chat) }
}

/** The MCP server says an agent opened a session; the ACP chat waiting for it may go on. */
export function agentSessionOpened(args: unknown): void {
  if (!isRecord(args) || args.kind !== 'acp') return
  const { chat } = args
  if (typeof chat !== 'string') return
  waitingChats.get(chat)?.()
  waitingChats.delete(chat)
}

/**
 * The last connection a session's calls came over closed, as when another window
 * took the MCP server: its agents stay for `SESSION_GRACE_MS`, presence, frames and all, and
 * leave only if it has not called again by then. Another window registering never ends a session.
 */
export function sessionDisconnected(sessionId: string): void {
  // Its beats cannot reach this window now; the grace decides instead.
  clearTimeout(heartbeats.get(sessionId))
  heartbeats.delete(sessionId)
  for (const agent of sessionAgents) {
    if (agent.session !== sessionId || agent.graceTimer || agent.lost) continue
    agent.graceTimer = setTimeout(() => remove(agent), SESSION_GRACE_MS)
  }
}

/** The session called again: its agents waiting out their grace stay. */
export function sessionReconnected(sessionId: string): void {
  for (const agent of sessionAgents) {
    if (agent.session !== sessionId || !agent.graceTimer) continue
    clearTimeout(agent.graceTimer)
    agent.graceTimer = undefined
  }
}

/** A session ended, as its client or the server says: its agents leave every document now. */
export function endAgentSession(sessionId: string): void {
  clearTimeout(heartbeats.get(sessionId))
  heartbeats.delete(sessionId)
  // Removing entries while iterating a Set is safe: visited ones stay visited.
  for (const agent of sessionAgents) if (agent.session === sessionId) remove(agent)
}

/**
 * The session's program says it is alive, as an MCP client's bridge does every
 * `AGENT_SESSION_HEARTBEAT_MS` (`packages/mcp/src/stdio/heartbeat.ts`): should it go quiet for
 * `SESSION_SILENT_MS`, its agents leave every document (`lose`). A session that never says it
 * leaves as before, when it ends or after `MCP_AGENT_GONE_MS`.
 */
export function sessionAlive(sessionId: string): void {
  clearTimeout(heartbeats.get(sessionId))
  heartbeats.set(sessionId, quietAfter(sessionId, SESSION_SILENT_MS))
}

function quietAfter(sessionId: string, ms: number): ReturnType<typeof setTimeout> {
  const due = Date.now() + ms
  return setTimeout(() => {
    // Firing late, the timer ran once the app was free again, with the session's beats maybe
    // still waiting behind it: they get one more beat's time to land.
    if (Date.now() - due > LATE_TIMER_MS) {
      heartbeats.set(sessionId, quietAfter(sessionId, AGENT_SESSION_HEARTBEAT_MS))
      return
    }
    heartbeats.delete(sessionId)
    // Losing entries while iterating a Set is safe: visited ones stay visited.
    for (const agent of sessionAgents) if (agent.session === sessionId) lose(agent)
  }, ms)
}
