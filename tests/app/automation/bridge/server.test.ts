import { afterEach, beforeEach, describe, expect, jest, spyOn, test } from 'bun:test'

import { AUTOMATION_SUPERSEDED_CLOSE_CODE } from '@open-pencil/collab/automation'
import { SceneGraph } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'
import { asDouble } from '@open-pencil/test-support/doubles'

import {
  SESSION_GRACE_MS,
  agentStarted,
  endAgentSession,
  type AgentSession
} from '@/app/automation/agents'
import * as handlersModule from '@/app/automation/bridge/handlers'
import { connectAutomation } from '@/app/automation/bridge/server'
import { createEditorStore, type EditorStore } from '@/app/editor/session'
import { editorLink, reconnectEditor } from '@/app/forevector/automation/editor-link'
import { presenceOf } from '@/app/presence/registry'
const claude: AgentSession = { session: 'bridge-session', kind: 'mcp', client: 'claude-code' }

/** A browser socket: closing it reports the close later, as the WebSocket close handshake does. */
class FakeSocket {
  static readonly OPEN = 1
  static opened: FakeSocket[] = []
  readyState = FakeSocket.OPEN
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => Promise<void>) | null = null
  onclose: ((event: { code: number; reason: string }) => void) | null = null
  onerror: ((event: unknown) => void) | null = null
  readonly sent: string[] = []

  constructor() {
    FakeSocket.opened.push(this)
  }

  send(data: string) {
    this.sent.push(data)
  }

  close() {
    this.readyState = 2
  }

  /** Reports the close the bridge asked for, or the server's, such as another window's taking it. */
  closed(code = 1000) {
    this.readyState = 3
    this.onclose?.({ code, reason: '' })
  }

  /** Delivers a tool call from the agent's MCP session. */
  async request(id: string) {
    await this.onmessage?.({
      data: JSON.stringify({ type: 'request', id, command: 'unknown', args: { agent: claude } })
    })
  }
}

const RealWebSocket = globalThis.WebSocket
let store: EditorStore

beforeEach(() => {
  FakeSocket.opened = []
  globalThis.WebSocket = asDouble<typeof WebSocket>(FakeSocket)
  store = createEditorStore(new SceneGraph())
})

afterEach(() => {
  endAgentSession(claude.session)
  store.preparationController.dispose()
  globalThis.WebSocket = RealWebSocket
  jest.useRealTimers()
})

function agents() {
  return presenceOf(store).agents.value
}

function openBridge() {
  const bridge = connectAutomation(() => store, 'token', 'ws://automation.test')
  return { bridge, socket: expectDefined(FakeSocket.opened.at(-1), 'socket') }
}

describe('automation bridge sessions', () => {
  test('restarting MCP keeps the agent of a session the new connection carries', async () => {
    agentStarted(store, claude, expectDefined(store.graph.getPages()[0], 'page').id)
    const old = openBridge()
    await old.socket.request('1')

    old.bridge.disconnect()
    const restarted = openBridge()
    await restarted.socket.request('2')
    old.socket.closed()
    expect(agents()).toHaveLength(1)

    restarted.bridge.disconnect()
    restarted.socket.closed()
    expect(agents()).toHaveLength(1)
  })

  test('a session that only an old connection carried ends once its grace runs out', async () => {
    jest.useFakeTimers()
    agentStarted(store, claude, expectDefined(store.graph.getPages()[0], 'page').id)
    const old = openBridge()
    await old.socket.request('1')

    old.bridge.disconnect()
    openBridge()
    old.socket.closed()
    expect(agents()).toHaveLength(1)
    jest.advanceTimersByTime(SESSION_GRACE_MS)
    expect(agents()).toHaveLength(0)
  })

  test('another window taking the server back never ends the session it carried', async () => {
    jest.useFakeTimers()
    agentStarted(store, claude, expectDefined(store.graph.getPages()[0], 'page').id)
    const ours = openBridge()
    await ours.socket.request('1')
    const id = agents()[0]?.id

    // Another window registers, and the server closes ours as superseded; ours waits for focus.
    const globals = globalThis as { window?: unknown; document?: unknown }
    globals.window = new EventTarget()
    globals.document = Object.assign(new EventTarget(), { visibilityState: 'hidden' })
    try {
      ours.socket.closed(AUTOMATION_SUPERSEDED_CLOSE_CODE)
      jest.advanceTimersByTime(SESSION_GRACE_MS / 2)
      expect(agents().map((agent) => agent.id)).toEqual([id])

      // This window takes it back, and the session's next call comes over the new connection.
      expect(reconnectEditor()).toBe(true)
    } finally {
      delete globals.window
      delete globals.document
    }
    const back = expectDefined(FakeSocket.opened.at(-1), 'socket')
    expect(back).not.toBe(ours.socket)
    await back.request('2')
    jest.advanceTimersByTime(SESSION_GRACE_MS)
    expect(agents().map((agent) => agent.id)).toEqual([id])
    ours.bridge.disconnect()
  })
})

/** A call that never finishes, as one waiting for the document does until it is cancelled. */
function pending(): Promise<unknown> {
  return new Promise<unknown>(() => {
    // Never settles.
  })
}

describe('automation bridge calls', () => {
  test('closing a connection cancels the calls that came over it', async () => {
    const signals: AbortSignal[] = []
    const handlers = spyOn(handlersModule, 'createAutomationCommandHandlers').mockReturnValue({
      handleRequest: (_store, _command, _args, signal) => {
        if (signal) signals.push(signal)
        return pending()
      },
      handleTargetCommand: pending
    })
    try {
      const { socket } = openBridge()
      void socket.request('1')
      void socket.request('2')
      expect(signals.map((signal) => signal.aborted)).toEqual([false, false])

      socket.closed()

      expect(signals.map((signal) => signal.aborted)).toEqual([true, true])
    } finally {
      handlers.mockRestore()
    }
  })
})

// Forevector: Settings says whether agents reach this window, from what its bridge saw.
describe('this window’s link to the MCP server', () => {
  test('follows the socket: registered, taken over, registered again on request, then off', () => {
    const { bridge, socket } = openBridge()
    expect(editorLink.value).toBe('connecting')

    socket.onopen?.()
    expect(editorLink.value).toBe('registered')
    expect(socket.sent.map((data) => JSON.parse(data).type)).toEqual(['register'])

    // A window taken over waits for focus, which it listens for on the window.
    const globals = globalThis as { window?: unknown; document?: unknown }
    globals.window = new EventTarget()
    globals.document = Object.assign(new EventTarget(), { visibilityState: 'hidden' })
    try {
      socket.readyState = 3
      socket.onclose?.({ code: AUTOMATION_SUPERSEDED_CLOSE_CODE, reason: 'superseded' })
      expect(editorLink.value).toBe('taken')

      // "Connect this window" opens a new socket at once rather than waiting for focus.
      expect(reconnectEditor()).toBe(true)
    } finally {
      delete globals.window
      delete globals.document
    }
    const again = expectDefined(FakeSocket.opened.at(-1), 'socket')
    expect(again).not.toBe(socket)
    again.onopen?.()
    expect(editorLink.value).toBe('registered')

    bridge.disconnect()
    expect(editorLink.value).toBe('off')
    expect(reconnectEditor()).toBe(false)
  })

  test('a bridge a newer one replaced no longer reports', () => {
    const old = openBridge()
    const current = openBridge()
    current.socket.onopen?.()

    old.bridge.disconnect()
    old.socket.closed()
    expect(editorLink.value).toBe('registered')

    current.bridge.disconnect()
  })
})
