import { invoke } from '@tauri-apps/api/core'
import * as v from 'valibot'

import { startHostProgram } from '@/app/tauri/host'

/**
 * Forevector: one-click connect on the desktop. The desktop app reads the settings file of the
 * app, merges Tomadora's entry into it, and hands the editor only the change, line by line, with
 * the secrets of other servers masked: the text of the file never reaches the editor
 * (`desktop/src/agents/connect`). Connect sends back which change the person saw and the digest of
 * the file it was made from; the desktop app makes the change again from the real file and writes
 * it only if the file is unchanged and the change is Tomadora's own.
 */

/** An app whose settings file the desktop app may add Tomadora to. */
export type ConfigTarget = 'claude-desktop' | 'codex'

/** Claude Desktop, by its own name; it is no coding agent, so the agent list does not name it. */
export const CLAUDE_DESKTOP_NAME = 'Claude Desktop'

/** The server entry an MCP client starts: the app's own launcher (`Tomadora mcp`). */
export interface ServerEntry {
  command: string
  args: readonly string[]
}

const diffRowSchema = v.union([
  v.object({ kind: v.picklist(['same', 'add', 'remove']), text: v.string() }),
  /** Unchanged lines left out between the changes. */
  v.object({ kind: v.literal('gap'), count: v.number() })
])
export type DiffRow = v.InferOutput<typeof diffRowSchema>

const refusalSchema = v.picklist(['malformed', 'unsafe-form'])
/** Why a file is left alone: it is not valid, or it holds Tomadora in a form not safe to edit. */
export type MergeRefusal = v.InferOutput<typeof refusalSchema>

const changeSchema = v.object({ diff: v.array(diffRowSchema), unchanged: v.boolean() })

const previewSchema = v.object({
  path: v.string(),
  exists: v.boolean(),
  digest: v.string(),
  outcome: v.variant('kind', [
    v.object({ kind: v.literal('refused'), reason: refusalSchema }),
    v.object({
      kind: v.literal('change'),
      asked: changeSchema,
      /** Codex only: the change with its tools approved. */
      approved: v.nullable(changeSchema),
      approvesAlready: v.boolean(),
      /** Some values of the file are masked in the change. */
      hidden: v.boolean()
    })
  ])
})

/** The preview the desktop app made, and what it was made for. */
export type ConnectPreview = v.InferOutput<typeof previewSchema> & {
  target: ConfigTarget
  port: number | null
}

const writtenSchema = v.object({ path: v.string(), backup: v.nullable(v.string()) })
export type ConfigWritten = v.InferOutput<typeof writtenSchema>

/** A change ready to write. */
export interface ConnectChange {
  kind: 'change'
  target: ConfigTarget
  path: string
  /** The file exists already; else Connect creates it. */
  exists: boolean
  diff: DiffRow[]
  /** The file already holds exactly this entry. */
  unchanged: boolean
  /** Values of other servers are masked in `diff`. */
  hidden: boolean
  digest: string
  port: number | null
  approve: boolean
}

/** A file left alone, and why. */
export interface ConnectRefusal {
  kind: 'refused'
  target: ConfigTarget
  path: string
  reason: MergeRefusal
}

export type ConnectPlan = ConnectChange | ConnectRefusal

/** Reads what the desktop app answered for `target`, launched on `port`. */
export function parseConnectPreview(
  raw: unknown,
  target: ConfigTarget,
  port: number | null
): ConnectPreview {
  return { ...v.parse(previewSchema, raw), target, port }
}

/** The change the preview shows; Codex with its tools approved when `approve`. */
export function connectPlan(preview: ConnectPreview, approve: boolean): ConnectPlan {
  const { target, path, outcome } = preview
  if (outcome.kind === 'refused') return { kind: 'refused', target, path, reason: outcome.reason }
  const approved = target === 'codex' && approve ? outcome.approved : null
  const change = approved ?? outcome.asked
  return {
    kind: 'change',
    target,
    path,
    exists: preview.exists,
    diff: change.diff,
    unchanged: change.unchanged,
    hidden: outcome.hidden,
    digest: preview.digest,
    port: preview.port,
    approve: approved !== null
  }
}

/** What Connect would change in the settings of `target`, as the desktop app shows it. */
export async function previewConnect(
  target: ConfigTarget,
  port: number | null
): Promise<ConnectPreview> {
  return parseConnectPreview(
    await invoke<unknown>('agent_config_preview', { target, port }),
    target,
    port
  )
}

/** Writes the previewed change; the desktop app refuses it if the file changed meanwhile. */
export async function writeConnect(change: ConnectChange): Promise<ConfigWritten> {
  const written = await invoke<unknown>('agent_config_write', {
    target: change.target,
    port: change.port,
    approve: change.approve,
    digest: change.digest
  })
  return v.parse(writtenSchema, written)
}

/** Opens Cursor on its own install confirmation, with the link the desktop app makes. */
export async function openCursorInstall(port: number | null): Promise<void> {
  await invoke('open_cursor_install', { port })
}

/** Where Run for me is: not run yet, running, or ended well or with an error. */
export type ClaudeCodeRunState = 'idle' | 'running' | 'done' | 'failed'

/** What Claude Code's `claude mcp add` said, and how it ended. */
export interface ClaudeCodeRun {
  output: string
  code: number | null
}

/**
 * Runs Claude Code's own `claude mcp add` for the app's launcher, through the desktop app's table
 * of programs, and resolves once it exits.
 */
export function addToClaudeCode(port: number | null): Promise<ClaudeCodeRun> {
  return new Promise((resolve, reject) => {
    let output = ''
    startHostProgram(
      { kind: 'addToClaudeCode', port },
      {
        onStdout: (data) => (output += data),
        onStderr: (data) => (output += data),
        onClose: ({ code }) => resolve({ output: output.trim(), code })
      }
    ).catch(reject)
  })
}
