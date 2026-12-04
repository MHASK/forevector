import { promiseTimeout } from '@vueuse/core'
import { reactive } from 'vue'

import { toError } from '@open-pencil/std/errors'

import { connectAutomation } from '@/app/automation/bridge/server'
import type { EditorStore } from '@/app/editor/active-store'
import { editorLink } from '@/app/forevector/automation/editor-link'
import { isTauri } from '@/app/tauri/env'

import { mcpFailure, type MCPFailure } from './failure'
import { automationWebSocketURL, getAutomationHealthFailure, type AutomationHealth } from './health'
import { setMCPToolDescriptors } from './preferences'
import {
  type AutomationServerHandle,
  readAutomationHealth,
  getAutomationStartupFailure,
  getMCPServerURL,
  spawnMCPIfNeeded
} from './spawn'

export type MCPRuntimeStatus = 'idle' | 'starting' | 'running' | 'stopped' | 'error'

export interface MCPRuntimeState {
  status: MCPRuntimeStatus
  endpoint: string
  version: string | null
  /** Whether the running server reports agents opening sessions; older servers do not. */
  agentSessionEvents: boolean
  /** Structured reason the server is unavailable; Settings renders translated copy. */
  failure: MCPFailure | null
  checking: boolean
  externallyManaged: boolean
  /**
   * Forevector: whether an editor is registered with the server, as its health last said. A server
   * runs without one, and then agents reach no document.
   */
  editorConnected: boolean
}

export type MCPRuntimeResult = { ok: true } | { ok: false; error: Error }

export interface MCPRuntimeDependencies {
  connect: (getStore: () => EditorStore, authToken: string | null) => () => void
  canConnect: () => boolean
  readHealth: (authToken?: string | null) => Promise<AutomationHealth | null>
  setToolDescriptors: (tools: NonNullable<AutomationHealth['tools']>) => void
  spawn: () => Promise<AutomationServerHandle | null>
  /** Diagnostics for the most recent spawn/health attempt. */
  getStartupFailure: () => MCPFailure | null
  getHealthFailure: () => MCPFailure | null
  /**
   * Forevector: how long a started server gives the editor to register before Settings says it did
   * not, as health checks so many times, so far apart; tests shorten it.
   */
  registrationWait?: { attempts: number; delayMs: number }
}

/** Forevector: the editor registers within moments of its server answering. */
const REGISTRATION_WAIT = { attempts: 20, delayMs: 250 }

/**
 * Turn a failed startup into the reason the user can act on. The spawn layer
 * records the real cause; without it every failure reads as one generic message.
 */
function describeStartupFailure(
  dependencies: MCPRuntimeDependencies,
  spawned: AutomationServerHandle | null
): MCPFailure {
  const startupFailure = dependencies.getStartupFailure()
  if (!spawned && startupFailure) return startupFailure

  const healthFailure = dependencies.getHealthFailure()
  if (healthFailure?.code === 'rejected' || healthFailure?.code === 'malformed') {
    return healthFailure
  }
  if (startupFailure) return startupFailure
  return mcpFailure('unreachable', getMCPServerURL())
}

/** Technical summary for logs; the UI renders translated copy from the code. */
function failureDetail(failure: MCPFailure): string {
  return failure.detail ? `${failure.code}: ${failure.detail}` : failure.code
}

export function createMCPRuntimeService(dependencies: MCPRuntimeDependencies) {
  const state = reactive<MCPRuntimeState>({
    status: 'idle',
    // Follows the port the server runs on, or the one Settings names before it does.
    get endpoint() {
      return getMCPServerURL()
    },
    version: null,
    agentSessionEvents: false,
    failure: null,
    checking: false,
    externallyManaged: false,
    editorConnected: false
  })

  let server: AutomationServerHandle | null = null
  let disconnectAutomation: (() => void) | null = null
  let activeStore: (() => EditorStore) | null = null
  let lifecycle: Promise<void> = Promise.resolve()

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const next = lifecycle.then(operation, operation)
    lifecycle = next.then(
      () => undefined,
      () => undefined
    )
    return next
  }

  function applyHealth(health: AutomationHealth): void {
    state.version = health.version ?? null
    state.agentSessionEvents = health.agentSessionEvents ?? false
    dependencies.setToolDescriptors(health.tools ?? [])
    state.status = 'running'
    // Forevector: a server that still waits for its editor keeps saying so until one registers.
    state.editorConnected = health.status === 'ok'
    if (state.editorConnected || state.failure?.code !== 'editor-not-connected')
      state.failure = null
  }

  /**
   * Forevector: after the editor connected to a server that had no editor yet, waits for it to
   * register; the health it registered by, or null when it never did.
   */
  async function waitForEditor(authToken: string | null): Promise<AutomationHealth | null> {
    const { attempts, delayMs } = dependencies.registrationWait ?? REGISTRATION_WAIT
    for (let attempt = 0; attempt < attempts; attempt++) {
      await promiseTimeout(delayMs)
      const health = await dependencies.readHealth(authToken)
      if (health?.status === 'ok') return health
    }
    return null
  }

  /** Forevector: a `quiet` check, as an open page repeats it, leaves the Restart button alone. */
  async function refreshOperation(quiet = false): Promise<MCPRuntimeResult> {
    if (!quiet) state.checking = true
    try {
      const health = await dependencies.readHealth(server?.authToken)
      if (health) {
        applyHealth(health)
        return { ok: true }
      }
      state.version = null
      state.agentSessionEvents = false
      state.editorConnected = false
      dependencies.setToolDescriptors([])
      if (state.status !== 'error') state.status = 'stopped'
      return { ok: true }
    } catch (error) {
      const runtimeError = toError(error)
      state.status = 'error'
      state.editorConnected = false
      state.failure = mcpFailure('unreachable', runtimeError.message)
      return { ok: false, error: runtimeError }
    } finally {
      if (!quiet) state.checking = false
    }
  }

  async function disconnectCurrentServer(): Promise<Error | null> {
    disconnectAutomation?.()
    disconnectAutomation = null
    const currentServer = server
    server = null
    try {
      await currentServer?.disconnect()
      return null
    } catch (error) {
      return toError(error)
    }
  }

  /**
   * Forevector: a restart (`confirmEditor`) is done once this editor registered with the new
   * server; the app's first start does not hold the launch's file opens back for it.
   */
  async function startOperation(confirmEditor = false): Promise<MCPRuntimeResult> {
    state.status = 'starting'
    state.failure = null
    state.externallyManaged = false
    let failure: MCPFailure | null
    let thrown: Error | null = null
    try {
      server = await dependencies.spawn()
      const health = await dependencies.readHealth(server?.authToken)
      if (health) {
        state.externallyManaged = server?.managed === false
        if (activeStore && dependencies.canConnect()) {
          disconnectAutomation = dependencies.connect(activeStore, server?.authToken ?? null)
        }
        applyHealth(health)
        // Forevector: a restart is done once this editor registered, or says why agents reach none.
        if (confirmEditor && disconnectAutomation && health.status !== 'ok') {
          const registered = await waitForEditor(server?.authToken ?? null)
          if (registered) applyHealth(registered)
          else {
            state.failure = mcpFailure(
              'editor-not-connected',
              `The server at ${state.endpoint} runs, but no editor registered with it (this window: ${editorLink.value}).`
            )
          }
        }
        return { ok: true }
      }
      failure = describeStartupFailure(dependencies, server)
    } catch (error) {
      thrown = toError(error)
      failure = describeStartupFailure(dependencies, server)
    }

    const disconnectError = await disconnectCurrentServer()
    const detail = failureDetail(failure)
    state.status = 'error'
    state.editorConnected = false
    state.failure = failure
    if (thrown) console.warn('[MCP]', detail, thrown)
    else console.warn('[MCP]', detail)
    return {
      ok: false,
      error: disconnectError
        ? new Error(`${detail}. Cleanup failed: ${disconnectError.message}`)
        : new Error(detail)
    }
  }

  async function stopOperation(releaseStore: boolean): Promise<MCPRuntimeResult> {
    const disconnectError = await disconnectCurrentServer()
    if (releaseStore) activeStore = null
    state.status = disconnectError ? 'error' : 'stopped'
    state.version = null
    state.agentSessionEvents = false
    state.editorConnected = false
    state.failure = disconnectError ? mcpFailure('unknown', disconnectError.message) : null
    state.externallyManaged = false
    dependencies.setToolDescriptors([])
    return disconnectError ? { ok: false, error: disconnectError } : { ok: true }
  }

  return {
    state,
    refresh: () => enqueue(() => refreshOperation()),
    /** Forevector: checks again without showing a check, for status that follows the editor. */
    poll: () => enqueue(() => refreshOperation(true)),
    start(getStore: () => EditorStore): Promise<MCPRuntimeResult> {
      activeStore = getStore
      return enqueue(() => startOperation())
    },
    stop: () => enqueue(() => stopOperation(true)),
    restart: () =>
      enqueue(async () => {
        const stopResult = await stopOperation(false)
        if (!stopResult.ok) return stopResult
        if (!activeStore) {
          const error = new Error('Editor is not ready')
          state.status = 'error'
          // Forevector: Settings shows why, rather than a bare "Error".
          state.failure = mcpFailure('unknown', 'No editor is open to connect to the MCP server.')
          return { ok: false, error }
        }
        return startOperation(true)
      })
  }
}

/** The local server runs with the desktop app, and in development with the dev server. */
export function localMCPAvailable(): boolean {
  return import.meta.env.DEV || isTauri()
}

const appMCPRuntime = createMCPRuntimeService({
  connect: (getStore, authToken) =>
    connectAutomation(getStore, authToken, automationWebSocketURL()).disconnect,
  canConnect: localMCPAvailable,
  readHealth: readAutomationHealth,
  setToolDescriptors: setMCPToolDescriptors,
  spawn: spawnMCPIfNeeded,
  getStartupFailure: getAutomationStartupFailure,
  getHealthFailure: getAutomationHealthFailure
})

export const mcpRuntime = appMCPRuntime.state
export const refreshMCPRuntime = appMCPRuntime.refresh
export const pollMCPRuntime = appMCPRuntime.poll
export const restartMCPRuntime = () => appMCPRuntime.restart()
export const startMCPRuntime = (getStore: () => EditorStore) => appMCPRuntime.start(getStore)
export const stopMCPRuntime = () => appMCPRuntime.stop()
