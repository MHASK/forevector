import { invoke } from '@tauri-apps/api/core'
import { compact } from 'es-toolkit/array'
import * as v from 'valibot'

import { startHostProgram, type HostProgram } from '@/app/tauri/host'

/**
 * One-click connect on the desktop. The desktop app reads the settings file of the
 * app, merges Onnich's entry into it, and hands the editor only the change, line by line, with
 * the secrets of other servers masked: the text of the file never reaches the editor
 * (`desktop/src/agents/connect`). Connect sends back which change the person saw and the digest of
 * the file it was made from; the desktop app makes the change again from the real file and writes
 * it only if the file is unchanged and the change is Onnich's own.
 */

/** An app whose settings file the desktop app may add Onnich to. */
export type ConfigTarget = 'claude-desktop' | 'codex'

/** Claude Desktop, by its own name; it is no coding agent, so the agent list does not name it. */
export const CLAUDE_DESKTOP_NAME = 'Claude Desktop'

/** The server entry an MCP client starts: the app's own launcher (`Onnich mcp`). */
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
/** Why a file is left alone: it is not valid, or it holds Onnich in a form not safe to edit. */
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

/** What Claude Code's `claude mcp` commands said, and how the last one ended. */
export interface ClaudeCodeRun {
  output: string
  code: number | null
}

type ClaudeCodeProgram = Extract<HostProgram, { kind: 'addToClaudeCode' | 'removeFromClaudeCode' }>

/**
 * Runs one of Claude Code's own `claude mcp` commands through the desktop app's table of
 * programs, and resolves once it exits.
 */
function runClaudeCode(program: ClaudeCodeProgram): Promise<ClaudeCodeRun> {
  return new Promise((resolve, reject) => {
    let output = ''
    startHostProgram(program, {
      onStdout: (data) => (output += data),
      onStderr: (data) => (output += data),
      onClose: ({ code }) => resolve({ output: output.trim(), code })
    }).catch(reject)
  })
}

/** Runs Claude Code's own `claude mcp add` for the app's launcher, and resolves once it exits. */
export function addToClaudeCode(port: number | null): Promise<ClaudeCodeRun> {
  return runClaudeCode({ kind: 'addToClaudeCode', port })
}

/**
 * The older names under which Claude Code holds this app's own server for every project, as the
 * desktop app reads Claude Code's settings; none when it cannot read them. Another server under
 * such a name is never listed.
 */
export async function claudeCodeOldEntries(): Promise<string[]> {
  return v.parse(v.array(v.string()), await invoke<unknown>('claude_code_old_entries'))
}

/**
 * Run for me: removes this app's entry under each of `oldNames` (`claudeCodeOldEntries`), so
 * Claude Code does not list the server twice, then adds it under its name. It stops at the first
 * command that fails; the output joins what each one printed.
 */
export async function replaceInClaudeCode(
  oldNames: readonly string[],
  port: number | null
): Promise<ClaudeCodeRun> {
  const outputs: string[] = []
  const ended = (run: ClaudeCodeRun): ClaudeCodeRun => {
    outputs.push(run.output)
    return { output: compact(outputs).join('\n'), code: run.code }
  }
  for (const name of oldNames) {
    const removed = ended(await runClaudeCode({ kind: 'removeFromClaudeCode', name }))
    if (removed.code !== 0) return removed
  }
  return ended(await addToClaudeCode(port))
}
