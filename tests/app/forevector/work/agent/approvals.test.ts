import { afterEach, describe, expect, test } from 'bun:test'

import {
  answerApproval,
  approvalAnswer,
  approvalFor,
  requestApproval
} from '@/app/forevector/work/agent/approvals'
import type { WorkApproval } from '@/app/forevector/work/tools/host'

import { clearTauriMocks, mockTauriIPC } from '#tests/helpers/tauri/mocks'

const APPROVAL: WorkApproval = {
  tool: 'archive_files',
  risk: { kind: 'archive', count: 1 },
  detail: ['Logo.fig']
}

const ask = (toolCallId: string, signal?: AbortSignal) =>
  requestApproval({ toolCallId, agent: 'Agent', approval: APPROVAL, signal })

let commands: string[] = []

afterEach(async () => {
  commands = []
  await clearTauriMocks()
})

describe("an agent's question about a step", () => {
  test('is a card in the chat on the desktop too, and no window opens', async () => {
    await mockTauriIPC((cmd) => {
      commands.push(cmd)
      return null
    })

    const allowed = ask('call-desktop')

    expect(approvalFor('call-desktop')?.question).toBe('Let Agent archive these files?')
    answerApproval('call-desktop', true)
    expect(await allowed).toBe(true)
    expect(approvalAnswer('call-desktop')).toBe(true)
    expect(commands).toEqual([])
  })

  test('waits for the person, and a stopped reply refuses', async () => {
    const stop = new AbortController()
    const allowed = ask('call-stopped', stop.signal)

    expect(approvalFor('call-stopped')).toBeDefined()
    stop.abort()

    expect(await allowed).toBe(false)
    expect(approvalFor('call-stopped')).toBeUndefined()
    expect(approvalAnswer('call-stopped')).toBe(false)
  })

  test('is a card in a browser', async () => {
    const allowed = ask('call-browser')

    answerApproval('call-browser', false)
    expect(await allowed).toBe(false)
  })
})
