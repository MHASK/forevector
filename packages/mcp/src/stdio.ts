#!/usr/bin/env node
import { randomUUID } from 'node:crypto'

import { McpServer } from '@modelcontextprotocol/server'
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio'

import { AGENT_SESSION_HEARTBEAT_MS } from '@onnich/collab/automation'
import { errorMessage } from '@onnich/std/errors'

import { MCP_SERVER_INSTRUCTIONS } from '#mcp/instructions'
import { resolveMCPRoot } from '#mcp/root'
import { MCP_VERSION, registerTools } from '#mcp/server'
import { createStdioRPCBridge } from '#mcp/stdio/bridge'
import { sessionHeartbeat } from '#mcp/stdio/heartbeat'
import type { ToolPolicy } from '#mcp/tool/metadata'
import { parseDisabledTools } from '#mcp/tool/policy'
import { narrowestScope, parseToolScope } from '#mcp/tool/scope'
import { CHANNEL_CAPABILITY, CHANNEL_POLL_MS, roomMessagePusher } from '#mcp/tool/teammates/channel'
import { readDiscoveryFile } from '#mcp/transport/discovery'

if (process.argv.includes('--version')) {
  process.stdout.write(`${MCP_VERSION}\n`)
  process.exit(0)
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  process.stdout.write(
    `onnich-mcp\n\n` +
      `Start the Onnich MCP stdio bridge.\n\n` +
      `Connects to the MCP server via Unix domain socket on macOS/Linux ` +
      `(with TCP fallback) or via TCP on Windows.\n` +
      `The MCP server is started by the Onnich\n` +
      `desktop app; this bridge only forwards stdio JSON-RPC to it.\n\n` +
      `Options:\n` +
      `  --help, -h    Show this help message\n` +
      `  --version     Print the version\n\n` +
      `Environment variables:\n` +
      `  ONNICH_MCP_SOCKET        Override socket path (auto-discovered from discovery file when unset)\n` +
      `  ONNICH_MCP_AUTH_TOKEN    Bearer token for RPC auth\n` +
      `  ONNICH_MCP_ROOT          Allowed directory for file-scoped tools\n` +
      `                               (default: home directory on Windows, cwd elsewhere)\n` +
      `  ONNICH_MCP_EVAL          Set to 1 to enable the eval tool\n` +
      `  ONNICH_MCP_DISABLED_TOOLS Comma-separated tool names to omit; defaults to the app setting\n` +
      `  ONNICH_MCP_SCOPE         "selection" to read only the selected layers; defaults to the app setting\n`
  )
  process.exit(0)
}

const discovery = await readDiscoveryFile()
const toolPolicy: ToolPolicy = {
  allowEval: process.env.ONNICH_MCP_EVAL === '1',
  disabledTools:
    process.env.ONNICH_MCP_DISABLED_TOOLS === undefined
      ? (discovery?.disabledTools ?? [])
      : parseDisabledTools(process.env.ONNICH_MCP_DISABLED_TOOLS),
  // The server enforces its own scope on every call; this keeps the tool list in step with it,
  // and lets the client limit itself further.
  scope: narrowestScope(
    discovery?.scope ?? 'document',
    parseToolScope(process.env.ONNICH_MCP_SCOPE)
  )
}
const mcpRoot = resolveMCPRoot(process.env.ONNICH_MCP_ROOT)
// Auth token: undefined → auto-discover from discovery file, empty string →
// disable auth, whitespace-only → reject (same fail-fast as index.ts to catch
// misconfiguration), otherwise → use the trimmed value.
const rawAuthToken = process.env.ONNICH_MCP_AUTH_TOKEN
if (rawAuthToken !== undefined && rawAuthToken !== '' && rawAuthToken.trim() === '') {
  process.stderr.write(
    'Error: ONNICH_MCP_AUTH_TOKEN is whitespace-only. Set a real token, or use an empty string to disable auth.\n'
  )
  process.exit(1)
}
function resolveAuthToken(raw: string | undefined): string | null | undefined {
  if (raw === undefined) return undefined
  if (raw === '') return null
  return raw.trim()
}
const authToken = resolveAuthToken(rawAuthToken)

// ONNICH_MCP_SOCKET is intentionally NOT forwarded as an explicit socketPath.
// The bridge reads the socket path from the discovery file (whose `socketPath`
// field records the override) via auto-discovery. Treating the env var as an
// explicit pin would prevent the bridge from following discovery updates after
// a server restart.
const bridge = createStdioRPCBridge({
  authToken,
  onReady: () => {
    process.stderr.write(
      'Connected to Onnich MCP server; document availability is checked per tool call\n'
    )
  },
  onReconnect: () => {
    process.stderr.write(
      'Reconnected to Onnich MCP server; document availability is checked per tool call\n'
    )
  }
})

// The name clients show for the server is the product's.
// Claude Code hears prompts from a room's shared session over its channel (`#mcp/tool/teammates/channel`).
const mcpServer = new McpServer(
  { name: 'onnich', version: MCP_VERSION },
  { instructions: MCP_SERVER_INSTRUCTIONS, capabilities: { experimental: CHANNEL_CAPABILITY } }
)
const agentSession = { id: randomUUID(), kind: 'mcp' } as const
// One client per process: its tool calls show as one agent in the app.
registerTools(mcpServer, {
  policy: toolPolicy,
  mcpRoot,
  sendRPC: bridge.sendRPC,
  agentSession
})
const sessionAgent = () => ({
  session: agentSession.id,
  kind: agentSession.kind,
  client: mcpServer.server.getClientVersion()?.name
})
const pushRoomMessages = roomMessagePusher(mcpServer, bridge.sendRPC, sessionAgent)
setInterval(pushRoomMessages, CHANNEL_POLL_MS).unref()
// Should this process die without its goodbye below, the beats stop and the app ends its agents.
const beat = sessionHeartbeat(bridge.sendRPC, sessionAgent)
beat()
setInterval(beat, AGENT_SESSION_HEARTBEAT_MS).unref()

// The client going away ends this session's agents in the app at once, their frames
// let go, as the HTTP server does for its sessions; a dropped connection to the app only starts
// their grace period there.
/** The longest the bridge waits to tell the app its session ended before it exits anyway. */
const SESSION_GOODBYE_MS = 1_000
let ending = false
async function endSession(): Promise<void> {
  if (ending) return
  ending = true
  const closed = bridge
    .sendRPC({ command: 'agent_session_closed', args: { session: agentSession.id } })
    .catch(() => undefined)
  await Promise.race([
    closed,
    new Promise<void>((resolve) => {
      setTimeout(resolve, SESSION_GOODBYE_MS)
    })
  ])
  process.exit(0)
}
process.stdin.on('end', () => void endSession())
process.on('SIGTERM', () => void endSession())
process.on('SIGINT', () => void endSession())

const transport = new StdioServerTransport()
mcpServer.connect(transport).catch((err) => {
  process.stderr.write(`Fatal: MCP connect failed — ${err instanceof Error ? err.message : err}\n`)
  process.exit(1)
})

process.on('uncaughtException', (err) => {
  process.stderr.write(`Fatal: ${err instanceof Error ? err.message : err}\n`)
  process.exit(1)
})

process.on('unhandledRejection', (reason: unknown) => {
  const message = errorMessage(reason)
  process.stderr.write(`Fatal: unhandled rejection — ${message}\n`)
  process.exit(1)
})
