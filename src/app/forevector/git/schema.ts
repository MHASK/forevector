/**
 * Forevector: what the desktop app's git commands answer (`desktop/src/git/`), checked as it
 * arrives: the webview trusts nothing the native side or a repository sends without a look.
 */
import * as v from 'valibot'

export const gitRepoInfoSchema = v.object({
  root: v.string(),
  name: v.string(),
  branch: v.nullish(v.string(), null),
  head: v.nullish(v.string(), null),
  detached: v.boolean(),
  unborn: v.boolean(),
  state: v.string(),
  bare: v.boolean(),
  usesLfs: v.boolean()
})
export type GitRepoInfo = v.InferOutput<typeof gitRepoInfoSchema>

export const gitSignatureSchema = v.object({ name: v.string(), email: v.string() })
export type GitSignature = v.InferOutput<typeof gitSignatureSchema>

export const gitWriteResultSchema = v.object({
  written: v.array(v.string()),
  removed: v.array(v.string()),
  unchanged: v.number()
})
export type GitWriteResult = v.InferOutput<typeof gitWriteResultSchema>

export const gitFileOutSchema = v.object({ path: v.string(), base64: v.string() })
export type GitFileOut = v.InferOutput<typeof gitFileOutSchema>

export const gitStatusSchema = v.object({ clean: v.boolean(), changed: v.array(v.string()) })
export type GitStatus = v.InferOutput<typeof gitStatusSchema>

export const gitCommitResultSchema = v.object({
  oid: v.nullish(v.string(), null),
  summary: v.string(),
  skipped: v.boolean()
})
export type GitCommitResult = v.InferOutput<typeof gitCommitResultSchema>

/** Where Home's Rename or Duplicate put a folder, and its commit (`git_place`). */
export const gitPlacedSchema = v.object({
  dir: v.string(),
  commit: gitCommitResultSchema
})
export type GitPlaced = v.InferOutput<typeof gitPlacedSchema>

export const gitLogEntrySchema = v.object({
  oid: v.string(),
  summary: v.string(),
  body: v.string(),
  author: v.string(),
  email: v.string(),
  time: v.number()
})
export type GitLogEntry = v.InferOutput<typeof gitLogEntrySchema>

export const gitFolderChangedSchema = v.object({ dir: v.string() })

/** A stored document's file key after `storage:`: `["git-folder","/repo/Checkout.tomadora"]`. */
export const storedFileKeySchema = v.pipe(
  v.string(),
  v.parseJson(),
  v.tuple([v.string(), v.string()])
)
