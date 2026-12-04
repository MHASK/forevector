/**
 * Forevector: the desktop app's git, as the webview calls it (`desktop/src/git/`). Rust owns every
 * repository write; the webview never reaches `.git` (the file scope denies it). Every command
 * names the file's `<Name>.tomadora` folder and finds its repository from there.
 */
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { fromUint8Array, toUint8Array } from 'js-base64'
import * as v from 'valibot'

import type { TomadoraFile } from '@open-pencil/core/io'

import {
  gitCommitResultSchema,
  gitFileOutSchema,
  gitFolderChangedSchema,
  gitLogEntrySchema,
  gitPlacedSchema,
  gitRepoInfoSchema,
  gitSignatureSchema,
  gitStatusSchema,
  gitWriteResultSchema,
  type GitCommitResult,
  type GitLogEntry,
  type GitPlaced,
  type GitRepoInfo,
  type GitSignature,
  type GitStatus,
  type GitWriteResult
} from './schema'

/** One file as the native side takes it: text as it is, bytes as Base64. */
interface GitFileIn {
  path: string
  text?: string
  base64?: string
}

/** A folder's files, in the form the git commands carry. */
export function gitFilesIn(files: readonly TomadoraFile[]): GitFileIn[] {
  return files.map((file) =>
    typeof file.data === 'string'
      ? { path: file.path, text: file.data }
      : { path: file.path, base64: fromUint8Array(file.data) }
  )
}

async function call<T>(
  command: string,
  args: Record<string, unknown>,
  schema: v.GenericSchema<unknown, T>
): Promise<T> {
  return v.parse(schema, await invoke<unknown>(command, args))
}

/** The repository holding `dir`, or null when it is in none. */
export function gitOpen(dir: string): Promise<GitRepoInfo | null> {
  return call('git_open', { dir }, v.nullable(gitRepoInfoSchema))
}

/** Starts a repository in `folder`, on `main`. */
export function gitInit(folder: string): Promise<GitRepoInfo> {
  return call('git_init', { folder }, gitRepoInfoSchema)
}

/** The person's name and email as git knows them, or null when it has none. */
export function gitIdentity(dir: string): Promise<GitSignature | null> {
  return call('git_identity', { dir }, v.nullable(gitSignatureSchema))
}

/** Makes the folder hold exactly `files`, rewriting only what changed. */
export function gitWriteFolder(
  dir: string,
  files: readonly TomadoraFile[]
): Promise<GitWriteResult> {
  return call('git_write_folder', { dir, files: gitFilesIn(files) }, gitWriteResultSchema)
}

/** Reads `bytes` back from the Base64 the native side sends. */
function filesOut(files: v.InferOutput<typeof gitFileOutSchema>[]): Map<string, Uint8Array> {
  return new Map(files.map((file) => [file.path, toUint8Array(file.base64)]))
}

/** The folder's files as they are on disk, by their path in it. */
export async function gitReadFolder(dir: string): Promise<Map<string, Uint8Array>> {
  return filesOut(await call('git_read_folder', { dir }, v.array(gitFileOutSchema)))
}

/** The folder's files as they were at `rev`, a commit or any revision git takes. */
export async function gitReadTree(dir: string, rev: string): Promise<Map<string, Uint8Array>> {
  return filesOut(await call('git_read_tree', { dir, rev }, v.array(gitFileOutSchema)))
}

/** Whether the folder on disk differs from its last commit. */
export function gitStatus(dir: string): Promise<GitStatus> {
  return call('git_status', { dir }, gitStatusSchema)
}

/**
 * Commits the folder as it is on disk, and only the folder: anything else the person staged
 * stays staged. `author` defaults to the person's git identity.
 */
export function gitCommit(
  dir: string,
  message: string,
  author: GitSignature | null = null
): Promise<GitCommitResult> {
  return call('git_commit', { dir, message, author }, gitCommitResultSchema)
}

/**
 * Commits `files` as the folder on the branch `refName`, without checking it out: the working
 * tree, the index and HEAD stay as they are. For task branches (`refs.ts`).
 */
export function gitCommitOnRef(
  dir: string,
  refName: string,
  files: readonly TomadoraFile[],
  message: string,
  author: GitSignature | null = null
): Promise<GitCommitResult> {
  return call(
    'git_commit_on_ref',
    { dir, refName, files: gitFilesIn(files), message, author },
    gitCommitResultSchema
  )
}

/**
 * Home's Rename, or with `keep` its Duplicate: moves the folder to `name` beside it, or copies it
 * there, and commits that as one change; the new folder is given to the editor.
 */
export function gitPlace(
  dir: string,
  name: string,
  keep: boolean,
  message: string,
  author: GitSignature | null = null
): Promise<GitPlaced> {
  return call('git_place', { dir, name, keep, message, author }, gitPlacedSchema)
}

/** Stops the folder's watcher, before Home moves the folder away from it. */
export function gitUnwatch(dir: string): Promise<void> {
  return invoke('git_unwatch', { dir })
}

/** Starts the folder's watcher again after `gitUnwatch`, for the listener still waiting. */
export function gitRewatch(dir: string): Promise<void> {
  return invoke('git_watch', { dir })
}

/** The commits that changed the folder, newest first. */
export function gitLog(dir: string, limit: number): Promise<GitLogEntry[]> {
  return call('git_log', { dir, limit }, v.array(gitLogEntrySchema))
}

/**
 * Calls `changed` whenever the folder changes on disk in a way this app did not write, such as an
 * agent editing a frame file or a `git pull`; returns the stop.
 */
export async function watchGitFolder(dir: string, changed: () => void): Promise<() => void> {
  const unlisten = await listen<unknown>('git://folder-changed', (event) => {
    const payload = v.safeParse(gitFolderChangedSchema, event.payload)
    if (payload.success && payload.output.dir === dir) changed()
  })
  try {
    await invoke('git_watch', { dir })
  } catch (error) {
    unlisten()
    throw error
  }
  return () => {
    unlisten()
    invoke('git_unwatch', { dir }).catch(() => undefined)
  }
}
