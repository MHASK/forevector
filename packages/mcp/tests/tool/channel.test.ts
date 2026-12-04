import { describe, expect, test } from 'bun:test'

import type { RPCSender } from '#mcp/tool/rpc'
import { roomMessagePusher, type ChannelServer } from '#mcp/tool/teammates/channel'

/** A server whose client is `client`, keeping the notifications it sends. */
function server(client: string) {
  const sent: { method: string; params?: Record<string, unknown> }[] = []
  const mcpServer: ChannelServer = {
    server: {
      getClientVersion: () => ({ name: client, version: '1' }),
      notification: (notification: { method: string; params?: Record<string, unknown> }) => {
        sent.push(notification)
        return Promise.resolve()
      }
    }
  }
  return { mcpServer, sent }
}

const waiting = {
  ok: true,
  result: {
    prompts: [{ id: 'p1', author: 'Nblessing', role: 'comment', text: 'Darker hero' }]
  }
}

async function rounds(push: () => void, count: number) {
  for (let i = 0; i < count; i++) {
    push()
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0)
    })
  }
}

describe('prompts pushed over Claude Code’s channel', () => {
  test('each waiting prompt reaches Claude Code once, with who sent it and their role', async () => {
    const { mcpServer, sent } = server('claude-code')
    const asked: Record<string, unknown>[] = []
    const sendRPC: RPCSender = (body) => {
      asked.push(body)
      return Promise.resolve(waiting)
    }
    await rounds(
      roomMessagePusher(mcpServer, sendRPC, () => ({ session: 's1' })),
      3
    )
    expect(asked[0]).toEqual({ command: 'peek_room_messages', args: { agent: { session: 's1' } } })
    expect(sent).toHaveLength(1)
    expect(sent[0]?.method).toBe('notifications/claude/channel')
    expect(String(sent[0]?.params?.content)).toContain('Nblessing')
    expect(String(sent[0]?.params?.content)).toContain('(comment)')
    expect(sent[0]?.params?.meta).toEqual({
      source: 'tomadora_room',
      from: 'Nblessing',
      prompt_id: 'p1'
    })
  })

  test('other clients are not asked, and an app that is away pushes nothing', async () => {
    const codex = server('codex-mcp-client')
    let asked = 0
    const sendRPC: RPCSender = () => {
      asked++
      return Promise.resolve(waiting)
    }
    await rounds(
      roomMessagePusher(codex.mcpServer, sendRPC, () => null),
      2
    )
    expect(asked).toBe(0)
    const claude = server('claude-code')
    const away: RPCSender = () => Promise.reject(new Error('No app connected'))
    await rounds(
      roomMessagePusher(claude.mcpServer, away, () => null),
      2
    )
    expect(claude.sent).toHaveLength(0)
  })
})
