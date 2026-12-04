/**
 * Forevector: the tools of a person's own MCP servers for models the app calls directly with an
 * API key, as agents get them from their own config: the HTTP servers in Settings › MCP, and on
 * the desktop the stdio servers whose command line the person approved (`./stdio/`). Each server
 * is connected once and kept while it stays on and unchanged; a server that fails to connect is
 * left out of the chat, never in the way of it. Tool names are `mcp_<server>_<tool>`, so none
 * stands in for one of the app's own.
 */
import {
  Client,
  StreamableHTTPClientTransport,
  type CallToolResult,
  type Tool as MCPTool,
  type Transport
} from '@modelcontextprotocol/client'
import { jsonSchema, tool, type JSONSchema7, type ToolSet } from 'ai'

import { IS_TAURI } from '@open-pencil/core/constants'

import { describeDiagnosticError, recordMCPConnectionFailure } from '@/app/diagnostics'
import { appCredentialServices } from '@/app/settings/credentials/app'

import { readMCPStdioApproval } from './stdio/native'
import { enabledMCPStdioServers, matchesApproval } from './stdio/store'
import { HostStdioTransport, type StartHostProgram } from './stdio/transport'
import type { MCPStdioApproval, MCPStdioServerID } from './stdio/types'
import { enabledMCPConnections } from './store'
import type { MCPConnection } from './types'

/** How long a server has to connect and list its tools before the chat goes on without it. */
const CONNECT_TIMEOUT_MS = 20_000
/** The most characters of a tool's answer the model reads. */
const RESULT_MAX_LENGTH = 64_000
const TOOL_NAME_MAX_LENGTH = 64

/** A server to connect: its id, what it is called, what it connects with, and how. */
export interface UserMCPServer {
  id: string
  name: string
  /** Changes when the server's settings do, which connects it again. */
  signature: string
  transport: () => Promise<Transport>
}

interface Connected {
  signature: string
  client: Client
}

const pool = new Map<string, Promise<Connected>>()

function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${what} did not answer in time.`)), ms)
    })
  ]).finally(() => clearTimeout(timer))
}

function slug(text: string): string {
  return text
    .normalize('NFKD')
    .replaceAll(/[^A-Za-z0-9_-]+/g, '_')
    .replaceAll(/_+/g, '_')
    .replaceAll(/^_|_$/g, '')
}

/** A tool's name for the model: `mcp_<server>_<tool>`, within providers' 64 characters. */
export function userMCPToolName(server: string, toolName: string, taken: ReadonlySet<string>) {
  const base = `mcp_${slug(server) || 'server'}_${slug(toolName) || 'tool'}`.slice(
    0,
    TOOL_NAME_MAX_LENGTH
  )
  let name = base
  for (let n = 2; taken.has(name); n++) {
    const suffix = `_${n}`
    name = `${base.slice(0, TOOL_NAME_MAX_LENGTH - suffix.length)}${suffix}`
  }
  return name
}

/** A tool's answer as text for the model: its text parts, and a note for anything else. */
export function userMCPResultText(result: CallToolResult): string {
  const parts = result.content.map((part) => {
    if (part.type === 'text') return part.text
    if (part.type === 'resource' && 'text' in part.resource) return part.resource.text
    return `[${part.type} omitted]`
  })
  if (result.structuredContent && !parts.length)
    parts.push(JSON.stringify(result.structuredContent))
  const text = parts.join('\n')
  return text.length > RESULT_MAX_LENGTH ? `${text.slice(0, RESULT_MAX_LENGTH)}\n[cut]` : text
}

async function connect(server: UserMCPServer): Promise<Connected> {
  const client = new Client({ name: 'tomadora', version: '1.0.0' })
  client.onclose = () => {
    // A server that ended is connected afresh the next time.
    void pool.get(server.id)?.then(
      (entry) => entry.client === client && pool.delete(server.id),
      () => false
    )
  }
  await withTimeout(client.connect(await server.transport()), CONNECT_TIMEOUT_MS, server.name)
  return { signature: server.signature, client }
}

function connected(server: UserMCPServer): Promise<Connected> {
  const known = pool.get(server.id)
  if (known) {
    return known.then((entry) => {
      if (entry.signature === server.signature) return entry
      pool.delete(server.id)
      void entry.client.close().catch(() => undefined)
      return connected(server)
    })
  }
  const started = connect(server)
  pool.set(server.id, started)
  started.catch(() => {
    if (pool.get(server.id) === started) pool.delete(server.id)
  })
  return started
}

/** Lets go of servers no longer on, or all of them. */
export async function closeUserMCPServers(keep: ReadonlySet<string> = new Set()): Promise<void> {
  const leaving = [...pool].filter(([id]) => !keep.has(id))
  for (const [id] of leaving) pool.delete(id)
  await Promise.all(
    leaving.map(([, entry]) => entry.then((value) => value.client.close()).catch(() => undefined))
  )
}

function inputSchemaOf(mcpTool: MCPTool) {
  // The server's own JSON Schema, passed on as it gave it.
  const schema = mcpTool.inputSchema as JSONSchema7
  return jsonSchema<Record<string, unknown>>({ properties: {}, ...schema })
}

/** The tools of `servers`, connecting those not connected yet. */
export async function userMCPToolsOf(servers: readonly UserMCPServer[]): Promise<ToolSet> {
  await closeUserMCPServers(new Set(servers.map((server) => server.id)))
  const listed = await Promise.all(
    servers.map(async (server) => {
      try {
        const { client } = await connected(server)
        const { tools } = await withTimeout(client.listTools(), CONNECT_TIMEOUT_MS, server.name)
        return { server, client, tools }
      } catch (error) {
        console.warn(`Could not reach the MCP server ${server.name}`, error)
        recordMCPConnectionFailure({ operation: 'connect', ...describeDiagnosticError(error) })
        return null
      }
    })
  )
  const toolSet: ToolSet = {}
  const taken = new Set<string>()
  for (const entry of listed) {
    if (!entry) continue
    for (const mcpTool of entry.tools) {
      const name = userMCPToolName(entry.server.name, mcpTool.name, taken)
      taken.add(name)
      toolSet[name] = tool({
        description: `${mcpTool.description ?? mcpTool.name} (from the MCP server ${entry.server.name})`,
        inputSchema: inputSchemaOf(mcpTool),
        execute: async (args) => {
          const result = await entry.client.callTool({ name: mcpTool.name, arguments: args })
          const text = userMCPResultText(result)
          return result.isError ? { error: text || 'The tool failed.' } : { result: text }
        }
      })
    }
  }
  return toolSet
}

async function httpServer(connection: MCPConnection): Promise<UserMCPServer> {
  let token: string | null = null
  if (connection.authentication.type === 'bearer') {
    token = await appCredentialServices.resolver.resolve(connection.authentication.credentialRef)
    if (!token) throw new Error(`${connection.name} needs a bearer token.`)
  }
  return {
    id: connection.id,
    name: connection.name,
    signature: JSON.stringify([connection.transport.url, connection.authentication.type]),
    transport: () =>
      Promise.resolve(
        new StreamableHTTPClientTransport(new URL(connection.transport.url), {
          requestInit: token ? { headers: { Authorization: `Bearer ${token}` } } : {}
        })
      )
  }
}

/** Where stdio servers run, and what each was approved as: the desktop app's, or a test's. */
export interface UserMCPHost {
  start: StartHostProgram
  approval: (id: MCPStdioServerID) => Promise<MCPStdioApproval | null>
}

async function desktopHost(): Promise<UserMCPHost> {
  const { startHostProgram } = await import('@/app/tauri/host')
  return { start: startHostProgram, approval: readMCPStdioApproval }
}

/** The person's servers that are on now: HTTP ones, then approved stdio ones on the desktop. */
export async function enabledUserMCPServers(given?: UserMCPHost): Promise<UserMCPServer[]> {
  const servers: UserMCPServer[] = []
  for (const connection of enabledMCPConnections.value) {
    try {
      servers.push(await httpServer(connection))
    } catch (error) {
      console.warn(`Could not use the MCP server ${connection.name}`, error)
    }
  }
  if (!given && !IS_TAURI) return servers
  const host = given ?? (await desktopHost())
  for (const server of enabledMCPStdioServers.value) {
    // Nothing runs that the person did not approve as it stands now.
    const approval = await host.approval(server.id).catch(() => null)
    if (!matchesApproval(server, approval)) continue
    servers.push({
      id: server.id,
      name: server.name,
      signature: JSON.stringify([server.command, server.args, server.envKeys]),
      transport: () => Promise.resolve(new HostStdioTransport(server.id, host.start))
    })
  }
  return servers
}

/** The tools of every server the person has on, for a direct model's tool loop. */
export async function userMCPTools(): Promise<ToolSet> {
  try {
    return await userMCPToolsOf(await enabledUserMCPServers())
  } catch (error) {
    console.warn('Could not read the MCP servers', error)
    return {}
  }
}
