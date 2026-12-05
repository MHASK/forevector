import { describe, expect, test } from 'bun:test'

import { sessionHeartbeat } from '#mcp/stdio/heartbeat'
import type { RPCSender } from '#mcp/tool/rpc'

const settle = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0)
  })

describe('the bridge’s heartbeat', () => {
  test('each beat tells the app the session is alive, with the session’s agent', async () => {
    const sent: Record<string, unknown>[] = []
    const sendRPC: RPCSender = (body) => {
      sent.push(body)
      return Promise.resolve({ ok: true })
    }
    const beat = sessionHeartbeat(sendRPC, () => ({ session: 's1', kind: 'mcp' }))
    beat()
    await settle()
    beat()
    await settle()
    expect(sent).toEqual([
      { command: 'agent_session_alive', args: { agent: { session: 's1', kind: 'mcp' } } },
      { command: 'agent_session_alive', args: { agent: { session: 's1', kind: 'mcp' } } }
    ])
  })

  test('beats wait for the one the app has not answered, and go on after one fails', async () => {
    const answers: { resolve: () => void; reject: (error: Error) => void }[] = []
    const sendRPC: RPCSender = () =>
      new Promise((resolve, reject) => {
        answers.push({ resolve: () => resolve({ ok: true }), reject })
      })
    const beat = sessionHeartbeat(sendRPC, () => ({ session: 's1' }))
    beat()
    beat()
    beat()
    expect(answers).toHaveLength(1)
    answers[0]?.reject(new Error('Onnich app is not connected'))
    await settle()
    beat()
    expect(answers).toHaveLength(2)
  })
})
