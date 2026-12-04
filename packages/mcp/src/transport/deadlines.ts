import { isRecord } from '@open-pencil/std/records'
import { SECOND_MS } from '@open-pencil/std/timing'

/**
 * How long each layer of a tool call waits. Each caller waits a little longer than what it calls,
 * so the innermost timeout answers first and the error says which layer gave up.
 */

/** How long the MCP server waits for an app to connect before a call that needs one fails. */
export const APP_WAIT_DEADLINE_MS = 10 * SECOND_MS
/** How long the app may take to answer one call it runs, such as a render or an export. */
export const APP_RPC_DEADLINE_MS = 20 * SECOND_MS
/** How long the server may take to answer a call over HTTP: waiting for the app, then its answer. */
export const SERVER_RPC_DEADLINE_MS = APP_WAIT_DEADLINE_MS + APP_RPC_DEADLINE_MS
/** How long a client of the server, such as the stdio bridge or the CLI, waits for a call in all. */
export const CLIENT_RPC_DEADLINE_MS = SERVER_RPC_DEADLINE_MS + 5 * SECOND_MS

/**
 * Forevector: how long the app may take to answer a call that waits on a slow outside step: a
 * picture an image service makes (`gpt-image-1` often takes 20 to 60 s), or a web page the desktop
 * app lays out in a hidden window, running its scripts first.
 */
export const SLOW_APP_RPC_DEADLINE_MS = 120 * SECOND_MS

/** Forevector: tools whose calls get `SLOW_APP_RPC_DEADLINE_MS` rather than the default. */
const SLOW_TOOLS: ReadonlySet<string> = new Set(['generate_image'])

/**
 * Forevector: whether a request to the app (`{ command, args }`, as `/rpc` and the app's socket
 * carry it) is one that waits on a slow outside step (`SLOW_APP_RPC_DEADLINE_MS`).
 */
export function isSlowRPC(body: Record<string, unknown>): boolean {
  const args = isRecord(body.args) ? body.args : {}
  if (body.command === 'tool') return typeof args.name === 'string' && SLOW_TOOLS.has(args.name)
  // A page by address: the desktop app renders it, scripts and all, before it lays it out.
  if (body.command === 'import_html') return typeof args.url === 'string'
  return false
}

/** Forevector: each layer's deadline for one request, the slow ones' longer at every layer. */
export function rpcDeadlines(body: Record<string, unknown>): {
  app: number
  server: number
  client: number
} {
  const app = isSlowRPC(body) ? SLOW_APP_RPC_DEADLINE_MS : APP_RPC_DEADLINE_MS
  const server = APP_WAIT_DEADLINE_MS + app
  return { app, server, client: server + (CLIENT_RPC_DEADLINE_MS - SERVER_RPC_DEADLINE_MS) }
}
