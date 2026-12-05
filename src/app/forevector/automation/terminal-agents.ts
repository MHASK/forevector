import { invoke } from '@tauri-apps/api/core'
import * as v from 'valibot'

import { AUTOMATION_HTTP_PORT } from '@onnich/core/constants'

import { automationHTTPURL } from '@/app/automation/mcp/health'
import { SERVER_NAME } from '@/app/cloud/pairing/setup'
import { IS_TAURI } from '@/constants'

/**
 * What a person runs once to let a terminal agent design in Onnich. The desktop app
 * is its own MCP launcher, `Onnich mcp` (`desktop/src/mcp_stdio`): it finds the running app's
 * server itself and connects with a token it reads there, so the commands name only the program,
 * hold no secret, and keep working after the app restarts with new tokens.
 */

/** The program agents start, as the desktop app reports itself. */
const launcherSchema = v.object({
  /** The app's executable. */
  path: v.pipe(v.string(), v.nonEmpty()),
  /** macOS runs the app from a temporary copy until it is moved out of Downloads. */
  temporary: v.boolean()
})
export type MCPLauncher = v.InferOutput<typeof launcherSchema>

/** The desktop app's launcher, or null in a browser, which has no program to start. */
export async function readMCPLauncher(): Promise<MCPLauncher | null> {
  if (!IS_TAURI) return null
  const reply = await invoke<unknown>('mcp_launcher').catch(() => null)
  const result = v.safeParse(launcherSchema, reply)
  return result.success ? result.output : null
}

/**
 * The port the launcher must be told: the server's when Settings moved it off the default, which
 * the launcher finds by itself; null on the default port.
 */
export function launcherPort(url: string = automationHTTPURL()): number | null {
  const port = Number(new URL(url).port)
  return Number.isInteger(port) && port > 0 && port !== AUTOMATION_HTTP_PORT ? port : null
}

/** A word a shell reads back unchanged: as it is when plain, else in single quotes. */
export function shellWord(word: string): string {
  return /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`
}

/**
 * Codex refuses a tool call it would ask about when it cannot ask, as `codex exec` cannot; this
 * setting approves the server's tools for such a run.
 */
export const CODEX_APPROVE_FLAG = `-c 'mcp_servers.${SERVER_NAME}.default_tools_approval_mode="approve"'`

export interface TerminalAgentSetup {
  /** Adds the server to Claude Code for every project (user scope). */
  claudeCode: string
  /** Adds the server to Codex's own configuration. */
  codex: string
  /** What a `codex exec` run adds so it may change the document. */
  codexApprove: string
  /** The `mcpServers` entry any other MCP client takes. */
  json: string
}

/** Removes this app's entry under an older name from Claude Code, before Run for me adds it. */
export function claudeCodeRemoveCommand(name: string): string {
  return `claude mcp remove --scope user ${name}`
}

/** What the launcher is started with: `mcp`, and the port when Settings moved it. */
export function launcherArgs(port: number | null): string[] {
  return ['mcp', ...(port === null ? [] : ['--port', String(port)])]
}

/** The commands that add Onnich to each kind of agent, for the launcher at `path`. */
export function terminalAgentSetup(path: string, port: number | null): TerminalAgentSetup {
  const args = launcherArgs(port)
  const command = [path, ...args].map(shellWord).join(' ')
  return {
    claudeCode: `claude mcp add --scope user ${SERVER_NAME} -- ${command}`,
    codex: `codex mcp add ${SERVER_NAME} -- ${command}`,
    codexApprove: CODEX_APPROVE_FLAG,
    json: mcpServersEntry(path, args)
  }
}

/** The `mcpServers` entry, laid out as such files are, its few arguments on one line. */
function mcpServersEntry(path: string, args: readonly string[]): string {
  return [
    '{',
    '  "mcpServers": {',
    `    ${JSON.stringify(SERVER_NAME)}: {`,
    `      "command": ${JSON.stringify(path)},`,
    `      "args": [${args.map((arg) => JSON.stringify(arg)).join(', ')}]`,
    '    }',
    '  }',
    '}'
  ].join('\n')
}
