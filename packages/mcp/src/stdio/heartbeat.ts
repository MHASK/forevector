/**
 * The bridge tells the app its session is alive every `AGENT_SESSION_HEARTBEAT_MS`
 * (`agent_session_alive`), so a client that dies without a goodbye, as a crash or a kill leaves
 * it, has its agents leave the room within seconds (`sessionAlive` in
 * `src/app/automation/agents.ts`) instead of holding frames and prompts for minutes. One beat at a
 * time: while the app is away, beats do not pile up behind the one waiting for it.
 */
import type { RPCSender } from '#mcp/tool/rpc'

/** What says the session `agent()` is alive, once; the bridge runs it on an interval. */
export function sessionHeartbeat(sendRPC: RPCSender, agent: () => unknown): () => void {
  let waiting = false
  return () => {
    if (waiting) return
    waiting = true
    // An app that is away hears the next beat once it is back.
    void sendRPC({ command: 'agent_session_alive', args: { agent: agent() } })
      .catch(() => undefined)
      .finally(() => {
        waiting = false
      })
  }
}
