/**
 * Forevector: how a space's Yjs document is laid out. The root names are shared with the team
 * server (`WORK_SPACE_ROOTS` in the Cloud contract), which keeps a text copy of every project's
 * space and writes a claim's take into it.
 *
 * ```
 * meta          Y.Map   { schema: 1, kind, projectId?, key }
 * fileStages    Y.Map<fileKey, { id, by, at }>             absent is Backlog
 * fileArchived  Y.Map<fileKey, { by, at } | null>
 * fileMoved     Y.Map<fileKey, spaceId | null>              the space it moved to
 * filePreviews  Y.Map<fileKey, hash | null>                 bytes are in the previews document
 * fileMoves     Y.Array<{ file, from, to, by, at }>         the newest 20 of each file
 * tasks         Y.Map<taskId, Y.Map>                        fields below
 * claims        Y.Map<claimKey, { task, run, base, user, device, at }>
 * brand         Y.Map                                       reserved for the brand kit
 * ```
 *
 * A file's fields are flat maps keyed by file, so two devices that first touch the same file
 * offline both keep their write. A task is a map of its own, made once by the device that makes
 * the task: `seq`, `title`, `description` (Y.Text), `status`, `priority`, `assignees`
 * (Y.Array), `agent`, `target`, `createdBy`, `createdAt`, `updatedAt`, `archived`, `run`, and
 * `activity` (Y.Array, the newest 200 events).
 *
 * Previews live in a second document per space, under `previews`, so they travel peer to peer
 * only and the server never holds image data.
 */
import * as v from 'valibot'

import { WORK_PREVIEWS_ROOT, WORK_SPACE_ROOTS } from '@open-pencil/cloud/contract'

import { stageMoveSchema } from '../schema'

export { WORK_PREVIEWS_ROOT, WORK_SPACE_ROOTS }

/** One stage move in `fileMoves`, naming its file. */
export const fileMoveSchema = v.object({ file: v.string(), ...stageMoveSchema.entries })

/** Joins a claim key's parts: task, run, base, user, and device. */
export const CLAIM_KEY_SEPARATOR = '\n'

/**
 * A claim on a run its runner left, written while the server was out of reach: the contest for
 * one run after one claim (`base`, empty for the first) is settled by the earliest `at`, then
 * the user id, then the device.
 */
export const claimEntrySchema = v.object({
  task: v.string(),
  run: v.string(),
  base: v.string(),
  user: v.string(),
  device: v.string(),
  at: v.number()
})
