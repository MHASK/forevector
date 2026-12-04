// Forevector: moved from the chat's history (`src/app/ai/chat/history/document.ts`), since Home's
// Board and tasks key files the same way the chat keys its conversations.
import { shallowRef } from 'vue'

import type { EditorStore } from '@/app/editor/active-store'
import { fileHandleKey, privatePathOf } from '@/app/forevector/file-handle-ids'

/** What a document's identity is read from. */
export type DocumentIdentitySource = Pick<
  EditorStore,
  'getSourceIdentity' | 'getStorageBinding' | 'getDocumentFilePath' | 'getRecoveryId'
>

/** Gives a file opened from a handle, with no path, an id that outlasts the handle. */
export interface FileHandleIds {
  resolveFile(handle: FileSystemFileHandle): Promise<string>
}

/**
 * An older id a caller kept handle files under, as the chat's `browser-file:<uuid>`, whose records
 * move to the file's one key once it is known.
 */
export interface LegacyFileHandleIds extends FileHandleIds {
  reassignDocument?(from: string, to: string, name: string): Promise<void>
}

const RECOVERY_PREFIX = 'recovery:'

/**
 * Forevector: the one key every side gives a file opened from a handle, Home's Recents', the
 * editor's, tasks' and the chat's: `file:<uuid>` (`@/app/forevector/file-handle-ids`).
 */
let fileKeys: FileHandleIds = { resolveFile: fileHandleKey }

/** Keys handle files with `ids` instead, as tests do. */
export function keyFileHandlesWith(ids: FileHandleIds): void {
  fileKeys = ids
}

const fileIds = new WeakMap<FileSystemFileHandle, string>()
/** Moves whenever a handle's key becomes known, so identities read in a computed follow. */
const learned = shallowRef(0)

/** Keys an older identity was replaced by, oldest first. */
const aliases = new Map<string, string>()
const aliasListeners = new Set<(from: string, to: string) => void>()

function alias(from: string, to: string) {
  if (from === to || aliases.get(from) === to) return
  aliases.set(from, to)
  for (const listener of aliasListeners) listener(from, to)
}

/**
 * Calls `listener` for each identity a file had before its one key was known (a tab's
 * `recovery:<id>` before its handle's key came, an older `browser-file:` id), and the key, those
 * known already first. Returns the stop.
 */
export function onFileKeyAlias(listener: (from: string, to: string) => void): () => void {
  for (const [from, to] of aliases) listener(from, to)
  aliasListeners.add(listener)
  return () => aliasListeners.delete(listener)
}

/** Records the key a handle goes by, as Home's Recents learn it. */
export function rememberFileIdentity(handle: FileSystemFileHandle, key: string): void {
  if (fileIds.get(handle) === key) return
  fileIds.set(handle, key)
  learned.value++
}

async function handleKey(handle: FileSystemFileHandle): Promise<string> {
  const known = fileIds.get(handle)
  if (known) return known
  const key = await fileKeys.resolveFile(handle)
  rememberFileIdentity(handle, key)
  return key
}

const migrated = new WeakSet<FileSystemFileHandle>()

/** Moves what an older id kept for the file to its key, once per handle. */
async function moveLegacy(handle: FileSystemFileHandle, key: string, legacy: LegacyFileHandleIds) {
  if (migrated.has(handle)) return
  migrated.add(handle)
  // Forevector: an older id never kept a file in private storage, and the chat must not keep its
  // handle, which Chromium cannot read back in a private window (`file-handle-ids.ts`).
  if (await privatePathOf(handle)) return
  const old = await legacy.resolveFile(handle)
  if (old === key) return
  alias(old, key)
  await legacy.reassignDocument?.(old, key, handle.name.replace(/\.[^.]+$/u, ''))
}

/**
 * The document's identity, giving a file opened from a handle its key first. `legacy` is an older
 * resolver whose ids are moved to that key.
 */
export async function resolveDocumentIdentity(
  editor: DocumentIdentitySource,
  legacy?: LegacyFileHandleIds
): Promise<string> {
  const handle = editor.getSourceIdentity().handle
  if (handle && !editor.getStorageBinding() && !editor.getDocumentFilePath()) {
    const recovery = `${RECOVERY_PREFIX}${editor.getRecoveryId()}`
    const key = await handleKey(handle)
    // What was keyed by the tab's copy before the key came is the file's.
    alias(recovery, key)
    if (legacy && legacy !== fileKeys) await moveLegacy(handle, key, legacy)
    return key
  }
  return documentIdentity(editor)
}

/**
 * The document's identity: `storage:[provider,id]`, `file:<path>`, a handle's key (`file:<uuid>`)
 * once known, or, for an unsaved copy, `recovery:<id>`. Runtime tab IDs are not document
 * identities; recovery IDs survive untitled recovery.
 */
export function documentIdentity(editor: DocumentIdentitySource): string {
  const binding = editor.getStorageBinding()
  if (binding) return `storage:${JSON.stringify([binding.providerId, binding.documentId])}`
  const path = editor.getDocumentFilePath()
  if (path) return `file:${path}`
  const handle = editor.getSourceIdentity().handle
  if (handle) {
    void learned.value
    const id = fileIds.get(handle)
    if (id) return id
  }
  return `${RECOVERY_PREFIX}${editor.getRecoveryId()}`
}

/** Whether an identity names a saved file rather than an unsaved copy's recovery. */
export function isSavedIdentity(identity: string): boolean {
  return !identity.startsWith(RECOVERY_PREFIX)
}
