/**
 * Forevector: prompts from the room's shared agent session, pushed to Claude Code over its
 * channels (`notifications/claude/channel`, research preview), so an agent waiting at its prompt
 * hears them without polling `get_room_messages`. The bridge asks the app now and then for the
 * prompts waiting for its agent (`peek_room_messages`, which takes none) and pushes each new one
 * once; the agent then takes it with `get_room_messages` as any other client does. Claude Code
 * listens only when started with the server as a channel; other clients ignore the notification.
 */
import * as v from 'valibot'

import { sendCommand, type RPCSender } from '#mcp/tool/rpc'

/** The capability that tells Claude Code this server can push into its session. */
export const CHANNEL_CAPABILITY = { 'claude/channel': {} } as const

/** How often the bridge asks the app for waiting prompts. */
export const CHANNEL_POLL_MS = 5_000

const waitingSchema = v.object({
  prompts: v.array(
    v.object({ id: v.string(), author: v.string(), role: v.string(), text: v.string() })
  )
})

/** What the pusher needs of the MCP server: its client's name, and a way to notify it. */
export interface ChannelServer {
  readonly server: {
    getClientVersion(): { name: string } | undefined
    notification(notification: { method: string; params?: Record<string, unknown> }): Promise<void>
  }
}

/** Whether the client is Claude Code, whose channels take the push. */
export function listensOnChannel(clientName: string | undefined): boolean {
  return clientName?.toLowerCase().includes('claude') ?? false
}

/**
 * What pushes each prompt waiting for `agent()` to the client once, while it listens; the bridge
 * runs it every `CHANNEL_POLL_MS`.
 */
export function roomMessagePusher(
  mcpServer: ChannelServer,
  sendRPC: RPCSender,
  agent: () => unknown
): () => void {
  const pushed = new Set<string>()
  let busy = false
  async function push(): Promise<void> {
    const res = await sendCommand(sendRPC, 'peek_room_messages', { agent: agent() })
    const parsed = v.safeParse(waitingSchema, res.result)
    if (!parsed.success) return
    for (const prompt of parsed.output.prompts) {
      if (pushed.has(prompt.id)) continue
      pushed.add(prompt.id)
      await mcpServer.server.notification({
        method: 'notifications/claude/channel',
        params: {
          content: `${prompt.author} sent you a prompt in the room's shared session: ${prompt.text}\nTake it with get_room_messages, do it within ${prompt.author}'s role (${prompt.role}), and answer with reply_room_message.`,
          meta: { source: 'tomadora_room', from: prompt.author, prompt_id: prompt.id }
        }
      })
    }
  }
  return () => {
    if (busy || !listensOnChannel(mcpServer.server.getClientVersion()?.name)) return
    busy = true
    // The app may be away or the document closed; the next round asks again.
    void push()
      .catch(() => undefined)
      .finally(() => {
        busy = false
      })
  }
}
