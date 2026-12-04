import { afterEach, describe, expect, test } from 'bun:test'

import { answerAsk, askForCall, callAnswer, listAsks } from '@/app/forevector/asks/asks'
import {
  answerDesktopAsk,
  desktopAsks,
  readDesktopAsks,
  refreshDesktopAsks
} from '@/app/forevector/asks/desktop'

import { clearTauriMocks, mockTauriIPC } from '#tests/helpers/tauri/mocks'

/** A tool request as `permission_pending` lists it. */
const TOOL = {
  id: 3,
  kind: 'tool',
  agent: 'Claude Code',
  params: {
    toolCall: {
      toolCallId: 'call-7',
      title: 'Run ls',
      kind: 'execute',
      rawInput: { command: 'ls' }
    },
    options: [
      { optionId: 'allow-once', name: 'Allow', kind: 'allow_once' },
      { optionId: 'reject-once', name: 'Reject', kind: 'reject_once' }
    ]
  },
  token: 'a1b2',
  expiresInMs: 1_800_000
}
const FILE = {
  id: 4,
  kind: 'file',
  client: 'codex',
  tool: 'open_document',
  write: true,
  path: '/Users/me/Coffee roaster.fig',
  token: 'c3d4',
  expiresInMs: 1_800_000
}

let calls: { cmd: string; args: unknown }[] = []
let pending: unknown[] = []

async function desktop() {
  await mockTauriIPC((cmd, args) => {
    calls.push({ cmd, args })
    if (cmd === 'permission_pending') return pending
    if (cmd === 'permission_reply') return null
    return null
  })
}

afterEach(async () => {
  calls = []
  pending = []
  await clearTauriMocks()
})

describe("the desktop app's questions in the chat", () => {
  test('reads each question with the token that answers it', () => {
    const read = readDesktopAsks([TOOL, FILE, { id: 5, kind: 'other', token: 'e5' }, 'junk'])
    expect(read.asks.map((ask) => [ask.question.id, ask.question.kind, ask.token])).toEqual([
      [3, 'tool', 'a1b2'],
      [4, 'file', 'c3d4']
    ])
    expect(read.unreadable).toEqual([{ id: 5, token: 'e5' }])
    // The call the transcript shows it under.
    const [tool] = read.asks
    expect(tool && listAsks([tool], [])[0]?.toolCallId).toBe('call-7')
  })

  test('answers with the question’s id and token, and refuses one it cannot show', async () => {
    await desktop()
    pending = [TOOL, { id: 8, kind: 'mystery', token: 'f6' }]
    await refreshDesktopAsks()

    expect(desktopAsks.value.map((ask) => ask.question.id)).toEqual([3])
    expect(calls).toContainEqual({
      cmd: 'permission_reply',
      args: { id: 8, token: 'f6', option: null }
    })

    const [ask] = desktopAsks.value
    if (!ask) throw new Error('no question')
    expect(await answerDesktopAsk(ask, 'allow-once')).toBe(true)
    expect(calls.at(-1)).toEqual({
      cmd: 'permission_reply',
      args: { id: 3, token: 'a1b2', option: 'allow-once' }
    })
    // Its card goes at once.
    expect(desktopAsks.value).toEqual([])
  })

  test('a card under a call says how it was answered', async () => {
    await desktop()
    pending = [TOOL]
    await refreshDesktopAsks()
    const ask = askForCall('call-7')
    if (!ask) throw new Error('no question for the call')

    await answerAsk(ask, 'reject-once')

    expect(callAnswer('call-7')).toBe(false)
    expect(calls.at(-1)).toEqual({
      cmd: 'permission_reply',
      args: { id: 3, token: 'a1b2', option: 'reject-once' }
    })
  })

  test('an answer the app did not take reads the questions again', async () => {
    await mockTauriIPC((cmd, args) => {
      calls.push({ cmd, args })
      if (cmd === 'permission_reply')
        throw new Error('The question waited too long and was refused.')
      if (cmd === 'permission_pending') return pending
      return null
    })
    pending = [FILE]
    await refreshDesktopAsks()
    const [ask] = desktopAsks.value
    if (!ask) throw new Error('no question')
    pending = []

    expect(await answerDesktopAsk(ask, 'allow')).toBe(false)
    await Promise.resolve()
    expect(calls.filter((call) => call.cmd === 'permission_pending').length).toBe(2)
  })
})
