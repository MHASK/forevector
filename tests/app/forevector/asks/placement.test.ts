import { afterEach, describe, expect, test } from 'bun:test'

import { listAsks, type AgentAsk } from '@/app/forevector/asks/asks'
import type { DesktopAsk } from '@/app/forevector/asks/desktop'
import { askPlace, asksAt, inlineCalls, showInline } from '@/app/forevector/asks/placement'
import type { PendingApproval } from '@/app/forevector/work/agent/approvals'

function toolAsk(id: number, toolCallId: string): DesktopAsk {
  return {
    token: `token-${id}`,
    question: {
      id,
      kind: 'tool',
      agent: 'Claude',
      params: {
        toolCall: { toolCallId, title: 'Run ls', kind: 'execute', rawInput: { command: 'ls' } },
        options: [
          { optionId: 'allow', name: 'Allow', kind: 'allow_once' },
          { optionId: 'reject', name: 'Reject', kind: 'reject_once' }
        ]
      }
    }
  }
}

const FILE_ASK: DesktopAsk = {
  token: 'token-file',
  question: {
    id: 9,
    kind: 'file',
    client: 'claude-code',
    tool: 'save_document',
    write: true,
    path: '/Users/me/Coffee roaster.fig'
  }
}

const WORK: PendingApproval = {
  toolCallId: 'call-work',
  agent: 'Agent',
  question: 'Let Agent archive these files?',
  detail: ['Logo.fig']
}

const ASKS: AgentAsk[] = listAsks([toolAsk(1, 'call-tool'), FILE_ASK], [WORK])
const keys = (asks: AgentAsk[]) => asks.map((ask) => ask.key)

const stops: (() => void)[] = []
afterEach(() => {
  for (const stop of stops.splice(0)) stop()
})

describe("where an agent's question shows", () => {
  test('reads which call each question is about', () => {
    expect(ASKS.map((ask) => [ask.key, ask.toolCallId])).toEqual([
      ['desktop:1', 'call-tool'],
      ['desktop:9', null],
      ['work:call-work', 'call-work']
    ])
  })

  test("in the editor's chat while a file is in front, in Home's pane otherwise", () => {
    expect(askPlace('document')).toBe('editor')
    expect(askPlace('canvas')).toBe('canvas')
    expect(askPlace('home')).toBe('home')
    expect(askPlace('new-file')).toBe('home')
    expect(askPlace(undefined)).toBe('home')

    const inline = new Set<string>()
    expect(keys(asksAt('editor', { asks: ASKS, front: 'document', inline }))).toEqual(keys(ASKS))
    expect(asksAt('home', { asks: ASKS, front: 'document', inline })).toEqual([])
    // No file open: Home's agent pane takes every question, the editor's chat none.
    expect(keys(asksAt('home', { asks: ASKS, front: 'home', inline }))).toEqual(keys(ASKS))
    expect(asksAt('editor', { asks: ASKS, front: 'home', inline })).toEqual([])
  })

  // Home's pane stays mounted behind an artboard canvas's tab, where nobody sees it.
  test("in the canvas's own chat while an artboard canvas is in front, never Home's hidden pane", () => {
    const inline = new Set<string>()
    expect(keys(asksAt('canvas', { asks: ASKS, front: 'canvas', inline }))).toEqual(keys(ASKS))
    expect(asksAt('home', { asks: ASKS, front: 'canvas', inline })).toEqual([])
    expect(asksAt('editor', { asks: ASKS, front: 'canvas', inline })).toEqual([])
    expect(asksAt('canvas', { asks: ASKS, front: 'document', inline })).toEqual([])
    expect(asksAt('canvas', { asks: ASKS, front: 'home', inline })).toEqual([])
  })

  test('under its call while a transcript on screen shows the call, and only there', () => {
    const inline = new Set(['call-tool'])
    // A file or mode question has no call: it always stands with the others.
    expect(keys(asksAt('editor', { asks: ASKS, front: 'document', inline }))).toEqual([
      'desktop:9',
      'work:call-work'
    ])
  })

  test('a card under a call counts while it shows, however many show it', () => {
    stops.push(showInline('call-tool'))
    const second = showInline('call-tool')
    expect(inlineCalls.value.has('call-tool')).toBe(true)
    second()
    second()
    expect(inlineCalls.value.has('call-tool')).toBe(true)
    stops.splice(0).forEach((stop) => stop())
    expect(inlineCalls.value.has('call-tool')).toBe(false)
  })
})
