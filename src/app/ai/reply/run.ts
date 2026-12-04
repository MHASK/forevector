import type { DocumentChange, PageSnapshot } from '@open-pencil/core'
import type { StepBudget } from '@open-pencil/core/tools'
import type { UndoEntry } from '@open-pencil/scene-graph/undo'

import { describeUndoneCalls, type CallRef } from '@/app/ai/chat/context'
import type { PreviewFocus } from '@/app/ai/preview/canvas'
import { DEFAULT_AGENT_STEPS, resolveAgentStepLimit } from '@/app/ai/reply/step-limit'
import { getActiveEditorStore } from '@/app/editor/active-store'
import type { EditorStore } from '@/app/editor/active-store'
import { agentDisplayName } from '@/app/forevector/teammates/label'
import { createAgentView, type AgentView } from '@/app/presence/agent-view'
import { addAgent, agentPlacement, presenceOf, type AgentHandle } from '@/app/presence/registry'

/**
 * One reply's run: the page it works on, its step budget, and the edits it made. It ends once,
 * finished, stopped, or failed; a tool that was already running finishes into the run it
 * started in, even after that run ended, so its edit stays part of that reply.
 */
/** An undo entry one of a run's tool calls pushed. */
export interface RunUndoCall extends CallRef {
  entry: UndoEntry
}

/** What a chat reply's undo entries start with, before the tool's name. */
export const AI_UNDO_PREFIX = 'AI'

/** The label of an AI tool call's undo entry, which Edit → Undo shows. */
export function aiUndoLabel(tool: string): string {
  return `${AI_UNDO_PREFIX}: ${tool}`
}

/**
 * Forevector: the chat a run belongs to in its document, so several chats reply in one document at
 * once, each with its own run, step budget, view and agent: the editor's chat is this lane, and
 * each agent run of a task its own (`task:<id>`, `forevector/work/agent/runs.ts`).
 */
export const EDITOR_RUN_LANE = ''

export class Run {
  currentSteps = 0
  /** Captured for the message in progress; settings changes apply to the next one. */
  readonly maxSteps: number
  /**
   * Forevector: where the run's agent works and looks, apart from the person's view: its page,
   * what it selected, and its own pan and zoom. The person's navigation does not move it, and
   * the agent's moves only it, which people see as the agent's presence.
   */
  readonly view: AgentView
  /** Each page as it was before the run first edited it, for `diff_changes`. */
  readonly baselines = new Map<string, PageSnapshot>()
  /** Undo entries the run's edits pushed, oldest first, with the calls that pushed them. */
  readonly undoCalls: RunUndoCall[] = []
  /** The run's own calls the model was told the user undid while the run went on. */
  readonly reportedUndone = new Set<string>()
  /** Tool calls that changed the document, which a stopped reply's transcript reports. */
  readonly changedCalls = new Set<string>()
  /** False once the reply finished, was stopped, or failed; its agent no longer moves. */
  active = true
  private toolsInFlight = 0
  private whenSettled: Promise<void> = Promise.resolve()
  private settle: () => void = () => undefined

  /**
   * Whether the built-in chat's agent shows the run's work on the canvas and follows its page
   * changes; an ACP agent's run shows through its own MCP session instead.
   */
  readonly presence: boolean
  /** Forevector: the chat the run belongs to in its document (`EDITOR_RUN_LANE`). */
  readonly lane: string

  constructor(
    maxSteps: number,
    pageId: string,
    presence = true,
    view?: AgentView,
    lane = EDITOR_RUN_LANE
  ) {
    this.maxSteps = resolveAgentStepLimit(maxSteps)
    this.view = view ?? createAgentView(null, pageId)
    this.presence = presence
    this.lane = lane
  }

  /** The page the run works on. The user's navigation does not move it; the agent's does. */
  get pageId(): string {
    return this.view.pageId ?? ''
  }

  hitLimit(): boolean {
    return this.currentSteps >= this.maxSteps
  }

  /** A tool started editing for this run; `settled` waits until every such tool is done. */
  beginTool(): void {
    if (this.toolsInFlight++ === 0) {
      this.whenSettled = new Promise((resolve) => {
        this.settle = resolve
      })
    }
  }

  endTool(): void {
    if (--this.toolsInFlight === 0) this.settle()
  }

  /** Resolves once no tool of this run is still editing. */
  settled(): Promise<void> {
    return this.whenSettled
  }
}

class RunState {
  run: Run
  /** The built-in chat as other people see it; one per document and lane, kept between replies. */
  agent: AgentHandle | null = null

  constructor(lane: string) {
    this.run = new Run(DEFAULT_AGENT_STEPS, '', true, undefined, lane)
  }
}

/** Forevector: each document's runs, one per lane (`EDITOR_RUN_LANE`). */
const runStates = new WeakMap<EditorStore, Map<string, RunState>>()

function getRunState(store?: EditorStore, lane = EDITOR_RUN_LANE): RunState {
  const target = store ?? getActiveEditorStore()
  let lanes = runStates.get(target)
  if (!lanes) {
    lanes = new Map()
    runStates.set(target, lanes)
  }
  const existing = lanes.get(lane)
  if (existing) return existing
  const created = new RunState(lane)
  lanes.set(lane, created)
  return created
}

/**
 * Begin a run on the page the user is viewing, as a message is sent. Forevector: in `lane`, whose
 * agent says it works on `task` when the lane is a task's run.
 */
export function startRun(
  store: EditorStore,
  maxSteps: number,
  model?: string,
  lane = EDITOR_RUN_LANE,
  task?: string
): Run {
  const state = getRunState(store, lane)
  const pageId = store.state.currentPageId
  // Forevector: what the agent's view shows goes to its presence while this run is at work.
  const view = createAgentView(store, pageId, (presence) => {
    if (state.run === run) agentAtWork(store, lane)?.update(presence)
  })
  const run = new Run(maxSteps, pageId, true, view, lane)
  state.run = run
  state.agent ??= addAgent(store, 'chat', model)
  state.agent.update({ status: 'thinking', model, pageId, ...(task && { task }) })
  return state.run
}

/** Each ACP chat's document and lane, by the chat id its agent's MCP session carries. */
const agentChats = new Map<string, { store: EditorStore; lane: string }>()

/** The document of the ACP chat `chat` names, where its agent's calls go unless they say. */
export function agentChatStore(chat: string | undefined): EditorStore | undefined {
  return chat === undefined ? undefined : agentChats.get(chat)?.store
}

/**
 * Begin a run for an ACP chat's reply. Its agent shows through its MCP session instead of as
 * the built-in chat, and its tool calls find the run by `chat` (`agentReplyRun`).
 */
export function startAgentRun(store: EditorStore, chat: string, lane = EDITOR_RUN_LANE): Run {
  const state = getRunState(store, lane)
  state.run = new Run(DEFAULT_AGENT_STEPS, store.state.currentPageId, false, undefined, lane)
  agentChats.set(chat, { store, lane })
  return state.run
}

/** The ACP chat is gone, so a late call from its agent belongs to no reply. */
export function forgetAgentChat(chat: string): void {
  agentChats.delete(chat)
}

/**
 * The reply an ACP agent's tool call belongs to: its chat's run while the reply goes on, when
 * the call edits the chat's own document. A call elsewhere stays an ordinary agent edit.
 */
export function agentReplyRun(store: EditorStore, chat: string | undefined): Run | null {
  const linked = chat === undefined ? undefined : agentChats.get(chat)
  if (!linked || linked.store !== store) return null
  const run = currentRun(store, linked.lane)
  return run.active ? run : null
}

/**
 * The reply finished, failed, or was stopped: the agent stays listed but leaves the canvas.
 * Only the first call counts, and a later run is not ended by an earlier one's late call.
 */
export function endRun(store: EditorStore, run = currentRun(store)): void {
  const state = getRunState(store, run.lane)
  if (!run.active) return
  run.active = false
  // Forevector: a run that changed the document is one git commit, once its tools settle.
  if (run.changedCalls.size > 0) commitFinishedRun(store, run, state.agent)
  if (state.run !== run || !run.presence) return
  state.agent?.update({
    status: 'idle',
    cursor: undefined,
    selection: undefined,
    outline: undefined
  })
}

/**
 * Forevector: commits a finished run (`forevector/teammates/run-commit.ts`) by its agent's name in
 * the room, "Claude · Mo": the built-in chat's, or the ACP agent's that worked in the document.
 */
function commitFinishedRun(store: EditorStore, run: Run, chatAgent: AgentHandle | null): void {
  const presence = presenceOf(store)
  const agents = presence.agents.value
  const agent = run.presence
    ? agents.find((entry) => entry.id === chatAgent?.id)
    : agents.find((entry) => entry.kind === 'acp')
  const name = agent ? agentDisplayName(agent, presence.ownerName.value) : 'Agent'
  void run
    .settled()
    .then(() => import('@/app/forevector/teammates/run-commit'))
    .then(({ commitRun }) => commitRun(store, name))
}

/** The run of the reply in progress, or of the last one, in `lane`. */
export function currentRun(store: EditorStore, lane = EDITOR_RUN_LANE): Run {
  return getRunState(store, lane).run
}

/** Whether the agent may still show where it works: its run is the latest and still going. */
function agentAtWork(store: EditorStore, lane = EDITOR_RUN_LANE): AgentHandle | null {
  const { agent, run } = getRunState(store, lane)
  return run.active && run.presence ? agent : null
}

/**
 * Point the run's agent at JSX it is still streaming: the element that appeared last, with
 * outlines of what it builds, until the tool runs and `markRunWork` names the real layers.
 */
export function markRunPreview(
  store: EditorStore,
  focus: PreviewFocus,
  lane = EDITOR_RUN_LANE
): void {
  agentAtWork(store, lane)?.update({
    status: 'editing',
    cursor: { ...focus.cursor, pageId: runPageId(store, lane) },
    selection: undefined,
    outline: focus.outline
  })
}

/** Point the run's agent at nodes a tool just created or changed. */
export function markRunWork(store: EditorStore, nodeIds: string[], lane = EDITOR_RUN_LANE): void {
  const agent = agentAtWork(store, lane)
  const placement = agentPlacement(store, nodeIds, runPageId(store, lane))
  if (!agent || !placement) return
  agent.update({ status: 'editing', ...placement })
}

/**
 * Point the run's agent at the layers a call changed, on whichever page they are, for calls such
 * as `eval` whose result names none. Only the outermost of them are outlined.
 */
export function markRunChange(
  store: EditorStore,
  change: DocumentChange,
  lane = EDITOR_RUN_LANE
): void {
  const { graph } = store
  const layers = new Set(
    [...change.created.map((node) => node.id), ...change.updated.map((update) => update.id)].filter(
      // Pages and the document root are where the agent works, not what it works on.
      (id) => id !== graph.rootId && graph.getNode(id)?.type !== 'CANVAS'
    )
  )
  const outermost = [...layers].filter((id) => {
    const parentId = graph.getNode(id)?.parentId
    return !parentId || !layers.has(parentId)
  })
  markRunWork(store, outermost, lane)
}

export function recordStep(store?: EditorStore, lane = EDITOR_RUN_LANE): void {
  getRunState(store, lane).run.currentSteps++
}

export function stepBudget(store: EditorStore, lane = EDITOR_RUN_LANE): StepBudget {
  const { currentSteps, maxSteps } = getRunState(store, lane).run
  return { current: currentSteps, max: maxSteps }
}

export function didHitStepLimit(store?: EditorStore, lane = EDITOR_RUN_LANE): boolean {
  return getRunState(store, lane).run.hitLimit()
}

/** The run's page, or the viewed page when no run has started or its page was deleted. */
export function runPageId(store: EditorStore, lane = EDITOR_RUN_LANE): string {
  const { pageId } = getRunState(store, lane).run
  return pageId && store.graph.getNode(pageId)?.type === 'CANVAS'
    ? pageId
    : store.state.currentPageId
}

/** The built-in chat's agent in this document, once it has replied. */
export function runAgentId(store: EditorStore, lane = EDITOR_RUN_LANE): string | undefined {
  return getRunState(store, lane).agent?.id
}

/**
 * Forevector: the agent a lane's runs show as in the document, once one replied; a task run's
 * claims frames as it edits (`forevector/work/agent/lanes.ts`).
 */
export function runAgentHandle(store: EditorStore, lane = EDITOR_RUN_LANE): AgentHandle | null {
  return runStates.get(store)?.get(lane)?.agent ?? null
}

/** Keep `snapshot` as the run's starting state of its page unless the run already edited it. */
export function recordRunBaseline(run: Run, snapshot: PageSnapshot): void {
  const pageId = snapshot.nodes.values().next().value?.id
  if (pageId && !run.baselines.has(pageId)) run.baselines.set(pageId, snapshot)
}

export function runBaseline(
  store: EditorStore,
  pageId: string,
  lane = EDITOR_RUN_LANE
): PageSnapshot | null {
  return getRunState(store, lane).run.baselines.get(pageId) ?? null
}

/**
 * Note the entry an edit just pushed, if it carries the run's label (`AI: <tool>`). An edit that
 * changed nothing pushes none, so the entry on top before it, `previous`, is not the edit's.
 */
export function recordRunUndoEntry(
  store: EditorStore,
  run: Run,
  call: CallRef,
  previous: UndoEntry | undefined
): void {
  const entry = store.undo.peekUndo()
  if (
    entry &&
    entry !== previous &&
    entry.label === aiUndoLabel(call.tool) &&
    !run.undoCalls.some((recorded) => recorded.entry === entry)
  ) {
    run.undoCalls.push({ ...call, entry })
  }
}

export function runUndoEntries(store: EditorStore, lane = EDITOR_RUN_LANE): readonly UndoEntry[] {
  return getRunState(store, lane).run.undoCalls.map(({ entry }) => entry)
}

/**
 * A note for the run's next tool result when the user undid or redid some of the run's own
 * edits since the model last heard; empty when nothing changed. Taking it counts as telling.
 */
export function takeRunUndoNote(store: EditorStore, run = currentRun(store)): string {
  const undone: CallRef[] = []
  const redone: CallRef[] = []
  for (const { entry, tool, toolCallId } of run.undoCalls) {
    const state = store.undo.stateOf(entry)
    if (state === 'undone' && !run.reportedUndone.has(toolCallId)) {
      undone.push({ tool, toolCallId })
      run.reportedUndone.add(toolCallId)
    } else if (state === 'applied' && run.reportedUndone.has(toolCallId)) {
      redone.push({ tool, toolCallId })
      run.reportedUndone.delete(toolCallId)
    }
  }
  return describeUndoneCalls({ undone, redone })
}
