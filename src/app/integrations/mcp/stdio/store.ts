/**
 * Forevector: the stdio MCP servers a person added (`./types.ts`), kept in this device's storage
 * without their variables' values. Saving one asks the desktop app to approve its command line
 * first (`./native.ts`): the person sees it in the approval dialog and allows it, and only then
 * is the server kept, so nothing runs that was not approved.
 */
import { StorageSerializers, useLocalStorage } from '@vueuse/core'
import { isEqual } from 'es-toolkit'
import * as v from 'valibot'
import { computed, ref } from 'vue'

import { IS_BROWSER, OPEN_PENCIL_MCP_SERVER } from '@open-pencil/core/constants'

import { mcpConnectionSettings } from '../store'
import { EnvNameError, parseEnv, quoteArg, splitArgs } from './command-line'
import { approveMCPStdioServer, forgetMCPStdioServer } from './native'
import type {
  MCPStdioApproval,
  MCPStdioDraft,
  MCPStdioServer,
  MCPStdioServerID,
  MCPStdioSettings
} from './types'

const STORAGE_KEY = 'tomadora:mcp-stdio-servers'
export const MCP_STDIO_NAME_MAX_LENGTH = 80
const ID_PATTERN = /^mcps-[a-z0-9._-]{1,60}$/

const serverSchema = v.object({
  id: v.pipe(v.string(), v.regex(ID_PATTERN)),
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(MCP_STDIO_NAME_MAX_LENGTH)),
  enabled: v.fallback(v.boolean(), false),
  command: v.pipe(v.string(), v.minLength(1)),
  args: v.array(v.string()),
  envKeys: v.fallback(v.array(v.string()), [])
})

export function parseMCPStdioSettings(value: unknown): MCPStdioSettings {
  const list = v.safeParse(
    v.object({ version: v.literal(1), servers: v.array(v.unknown()) }),
    value
  )
  if (!list.success) return { version: 1, servers: [] }
  const servers: MCPStdioServer[] = []
  for (const entry of list.output.servers) {
    const server = v.safeParse(serverSchema, entry)
    if (!server.success || servers.some((known) => known.id === server.output.id)) continue
    servers.push({ ...server.output, id: server.output.id as MCPStdioServerID })
  }
  return { version: 1, servers }
}

const stored = !IS_BROWSER
  ? ref<unknown>(null)
  : useLocalStorage<unknown>(STORAGE_KEY, null, {
      serializer: StorageSerializers.object,
      writeDefaults: false
    })

export const mcpStdioSettings = computed<MCPStdioSettings>({
  get: () => parseMCPStdioSettings(stored.value),
  set: (settings) => {
    stored.value = settings
  }
})

export const enabledMCPStdioServers = computed(() =>
  mcpStdioSettings.value.servers.filter((server) => server.enabled)
)

/** Whether `name` names no other server, of either kind, nor the app's own. */
export function isMCPServerNameFree(name: string, id: MCPStdioServerID | null): boolean {
  const lower = name.trim().toLowerCase()
  if (lower === OPEN_PENCIL_MCP_SERVER || lower === 'tomadora' || lower === 'open-pencil') {
    return false
  }
  return (
    !mcpStdioSettings.value.servers.some(
      (server) => server.id !== id && server.name.toLowerCase() === lower
    ) &&
    !mcpConnectionSettings.value.connections.some(
      (connection) => connection.name.toLowerCase() === lower
    )
  )
}

export function createMCPStdioDraft(server?: MCPStdioServer): MCPStdioDraft {
  return {
    id: server?.id ?? null,
    name: server?.name ?? '',
    command: server?.command ?? '',
    args: server ? server.args.map(quoteArg).join(' ') : '',
    env: '',
    enabled: server?.enabled ?? true
  }
}

/** A draft read as a server, and the variables to approve it with, or `keep` for its old ones. */
export interface MCPStdioPlan {
  server: MCPStdioServer
  env: Record<string, string> | 'keep'
}

/** Why a draft cannot be saved, by field, for the form to say in the person's language. */
export type MCPStdioDraftProblem =
  | { field: 'name'; code: 'missing' | 'long' | 'taken' }
  | { field: 'command'; code: 'missing' | 'launcher' }
  | { field: 'args'; code: 'quote' }
  | { field: 'env'; code: 'name'; name: string }

/** The programs a command may name by itself, as the desktop app allows them (`user_mcp.rs`). */
export const MCP_STDIO_LAUNCHERS: readonly string[] = [
  'npx',
  'bunx',
  'bun',
  'node',
  'deno',
  'uvx',
  'uv',
  'pipx',
  'python3',
  'python',
  'docker'
]

const isAbsolutePath = (command: string) =>
  command.startsWith('/') || /^[A-Za-z]:[\\/]/.test(command)

/** Reads a draft as a server, or says which field is wrong. */
export function planMCPStdioServer(
  draft: MCPStdioDraft
): { ok: true; plan: MCPStdioPlan } | ({ ok: false } & MCPStdioDraftProblem) {
  const name = draft.name.trim()
  if (!name) return { ok: false, field: 'name', code: 'missing' }
  if (name.length > MCP_STDIO_NAME_MAX_LENGTH) return { ok: false, field: 'name', code: 'long' }
  if (!isMCPServerNameFree(name, draft.id)) return { ok: false, field: 'name', code: 'taken' }
  const command = draft.command.trim()
  if (!command) return { ok: false, field: 'command', code: 'missing' }
  if (!isAbsolutePath(command) && !MCP_STDIO_LAUNCHERS.includes(command)) {
    return { ok: false, field: 'command', code: 'launcher' }
  }
  let args: string[]
  try {
    args = splitArgs(draft.args)
  } catch {
    return { ok: false, field: 'args', code: 'quote' }
  }
  const existing = draft.id
    ? mcpStdioSettings.value.servers.find((server) => server.id === draft.id)
    : undefined
  let env: Record<string, string> | 'keep' = 'keep'
  if (existing === undefined || draft.env.trim()) {
    try {
      env = parseEnv(draft.env)
    } catch (error) {
      const name = error instanceof EnvNameError ? error.variable : draft.env
      return { ok: false, field: 'env', code: 'name', name }
    }
  }
  const id = draft.id ?? (`mcps-${crypto.randomUUID()}` as MCPStdioServerID)
  return {
    ok: true,
    plan: {
      server: {
        id,
        name,
        enabled: draft.enabled,
        command,
        args,
        envKeys: env === 'keep' ? (existing?.envKeys ?? []) : Object.keys(env).toSorted()
      },
      env
    }
  }
}

/**
 * Keeps the plan's server, approving its command line with the desktop app first unless
 * `approve` is false, for an edit that kept the command line approved before.
 */
export async function saveMCPStdioServer(
  plan: MCPStdioPlan,
  approve = true
): Promise<MCPStdioServer> {
  const { server, env } = plan
  if (approve) await approveMCPStdioServer(server.id, server.command, server.args, env)
  const servers = mcpStdioSettings.value.servers.filter((entry) => entry.id !== server.id)
  const index = mcpStdioSettings.value.servers.findIndex((entry) => entry.id === server.id)
  servers.splice(index === -1 ? servers.length : index, 0, server)
  mcpStdioSettings.value = { version: 1, servers }
  return server
}

export function setMCPStdioServerEnabled(id: MCPStdioServerID, enabled: boolean): void {
  mcpStdioSettings.value = {
    version: 1,
    servers: mcpStdioSettings.value.servers.map((server) =>
      server.id === id ? { ...server, enabled } : server
    )
  }
}

export async function removeMCPStdioServer(id: MCPStdioServerID): Promise<void> {
  await forgetMCPStdioServer(id)
  mcpStdioSettings.value = {
    version: 1,
    servers: mcpStdioSettings.value.servers.filter((server) => server.id !== id)
  }
}

/** Whether the desktop app's approval is for this exact command line and these variables. */
export function matchesApproval(
  server: MCPStdioServer,
  approval: MCPStdioApproval | null
): boolean {
  return (
    approval !== null &&
    approval.command === server.command &&
    isEqual(approval.args, server.args) &&
    isEqual(approval.envKeys.toSorted(), server.envKeys.toSorted())
  )
}
