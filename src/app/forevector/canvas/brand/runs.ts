/**
 * The canvas chat's conversations. A chat is the requests sent in it, each a run of one agent:
 * the request, the agent and kind of work it went to, and what the agent printed as it worked.
 * A request sent while a run is going waits in the chat's queue and starts when that run ends.
 * Kept here rather than in the chat column, so switching the pane away and back keeps them.
 * Files the agent changes reach the canvas through the usual watch on the project's files.
 */
import { useLocalStorage } from '@vueuse/core'
import { computed, ref, shallowRef } from 'vue'

import { errorMessage, isAbortError } from '@open-pencil/std/errors'

import { runBridgeAgent } from '../files'
import { project } from '../state'
import { type AgentID, type TaskKind } from './schema'
import { brand } from './store'

/** A request as sent: what the person wrote, and the full prompt the agent gets. */
export interface AgentRequest {
  agent: AgentID
  kind: TaskKind
  request: string
  /** What the request pointed at on the canvas, as the chat names it. */
  target: string | null
  prompt: string
}

export interface AgentRun extends Omit<AgentRequest, 'prompt'> {
  id: number
  /** What the agent says and does, line by line. */
  lines: string[]
  /** What it prints to stderr: progress and diagnostics, copied on demand. */
  log: string[]
  status: 'running' | 'done' | 'failed' | 'stopped'
  code?: number
  /** Why the run could not start or went wrong, when the agent did not say. */
  error?: string
}

export interface AgentChat {
  id: number
  /** The first request, which names the chat in the list. */
  title: string
  started: Date
  runs: AgentRun[]
  queue: AgentRequest[]
}

export const chats = ref<AgentChat[]>([])
/** The chat shown; null is a new chat, which the first request starts. */
export const chatId = shallowRef<number | null>(null)
export const currentChat = computed(
  () => chats.value.find((chat) => chat.id === chatId.value) ?? null
)
export const runs = computed(() => currentChat.value?.runs ?? [])
export const running = computed(() => runs.value.some((run) => run.status === 'running'))

const controllers = new Map<number, AbortController>()
let nextId = 1

/** A run's lines are capped so a chatty agent does not slow the page. */
const MAX_LINES = 2000
/** A chat's title is its first request, cut to fit a row. */
const TITLE_LENGTH = 60

const DEFAULT_AGENTS: Record<TaskKind, AgentID> = {
  design: 'claude',
  images: 'codex',
  copy: 'claude'
}

/** Agents picked in the chat, per kind of work; otherwise the brand kit's choice. */
const picked = useLocalStorage<Partial<Record<TaskKind, AgentID>>>(
  'forevector:canvas-agent-for',
  {}
)

export function agentFor(kind: TaskKind): AgentID {
  return picked.value[kind] ?? brand.value?.agents[kind] ?? DEFAULT_AGENTS[kind]
}

export function pickAgent(kind: TaskKind, agent: AgentID): void {
  picked.value = { ...picked.value, [kind]: agent }
}

export function newChat(): void {
  chatId.value = null
}

export function openChat(id: number): void {
  chatId.value = id
}

function push(list: string[], line: string): void {
  if (list.length < MAX_LINES) list.push(line)
}

async function run(chat: AgentChat, request: AgentRequest): Promise<void> {
  const current = project.value
  if (!current) return
  const { prompt, ...shown } = request
  const id = nextId++
  chat.runs.push({ ...shown, id, lines: [], log: [], status: 'running' })
  // The reactive copy, so lines pushed below update the chat.
  const entry = chat.runs.at(-1)
  if (!entry) return
  const controller = new AbortController()
  controllers.set(id, controller)
  try {
    await runBridgeAgent(
      current.source,
      request.agent,
      prompt,
      (event) => {
        if (event.stream === 'stdout' && event.text !== undefined) push(entry.lines, event.text)
        else if (event.stream === 'stderr' && event.text !== undefined) push(entry.log, event.text)
        else if (event.stream === 'exit') entry.code = event.code
      },
      controller.signal
    )
    entry.status = entry.code === 0 ? 'done' : 'failed'
  } catch (error) {
    if (isAbortError(error)) entry.status = 'stopped'
    else {
      entry.status = 'failed'
      entry.error = errorMessage(error)
    }
  } finally {
    controllers.delete(id)
  }
  const next = chat.queue.shift()
  if (next) void run(chat, next)
}

/**
 * Sends a request in the chat shown, starting one if none is: it runs now, or waits in the
 * queue while another run in that chat is going.
 */
export function startRun(request: AgentRequest): void {
  let chat = currentChat.value
  if (!chat) {
    chats.value.unshift({
      id: nextId++,
      title: request.request.slice(0, TITLE_LENGTH),
      started: new Date(),
      runs: [],
      queue: []
    })
    chat = chats.value[0]
    chatId.value = chat.id
  }
  if (chat.runs.some((entry) => entry.status === 'running')) chat.queue.push(request)
  else void run(chat, request)
}

/** Stops the chat's running agent, and drops what waits in its queue. */
export function stopChat(chat: AgentChat): void {
  chat.queue.length = 0
  for (const entry of chat.runs) controllers.get(entry.id)?.abort()
}
