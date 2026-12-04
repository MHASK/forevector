import {
  workSpaceRoomId,
  type AccessRole,
  type ClaimWorkTaskInput,
  type PushedWorkSpace,
  type WorkSpace,
  type WorkTaskClaim
} from '#cloud/contract'
import type { CloudDatabase } from '#cloud/server/db'
import { contentRoleCan, projectContentRole } from '#cloud/server/teams/access'
import { TeamForbiddenError, TeamNotFoundError } from '#cloud/server/teams/errors'
import { requireProject } from '#cloud/server/teams/scope'
import { base64url } from 'jose'
import { fromUint8Array, toUint8Array } from 'js-base64'
import type { Kysely, Transaction } from 'kysely'

import { WorkSpaceRefusedError } from './errors'
import {
  claimInSpace,
  emptySpaceState,
  mergeSpaceUpdate,
  spaceDiff,
  spaceStateVector
} from './space'

/**
 * The password of a project space's peer-to-peer room, which only the project's editors get: a
 * key derived from the server's secret, the project, and the space's epoch, as a document room's.
 */
async function spaceRoomKey(authSecret: string, projectId: string, epoch: number) {
  const input = new TextEncoder().encode(`${authSecret}:space:${projectId}:${epoch}`)
  const key = await crypto.subtle.importKey('raw', input, 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode(`tomadora-space:${projectId}`),
      info: new TextEncoder().encode(`space-room:${epoch}`)
    },
    key,
    256
  )
  return base64url.encode(new Uint8Array(bits))
}

type SpaceRow = { state: Uint8Array; bytes: number; epoch: number }

export type WorkServiceOptions = {
  /** The server's secret, from which each space's room password is derived. */
  authSecret: string
  /** The time a claim is stamped with; the server's clock unless a test sets one. */
  now?: () => number
}

/**
 * Forevector: the server's copy of each project's work space: the person's role over the project
 * decides what they may do with it, viewers reading and editors writing, and the copy is kept as
 * one merged state, compacted on every write.
 */
export function createWorkService(database: Kysely<CloudDatabase>, options: WorkServiceOptions) {
  const now = options.now ?? Date.now

  /** The person's role over a project's files; a project they do not reach is not found. */
  async function roleIn(userId: string, projectId: string): Promise<AccessRole> {
    const { access } = await requireProject(database, userId, projectId, 'see')
    const role = projectContentRole(access, projectId)
    if (!role) throw new TeamNotFoundError()
    return role
  }

  async function requireEditor(userId: string, projectId: string): Promise<void> {
    const role = await roleIn(userId, projectId)
    if (!contentRoleCan(role, { document: ['edit'] })) throw new TeamForbiddenError()
  }

  async function readRow(
    transaction: Transaction<CloudDatabase> | Kysely<CloudDatabase>,
    projectId: string
  ): Promise<SpaceRow | undefined> {
    return transaction
      .selectFrom('projectSpace')
      .select(['state', 'bytes', 'epoch'])
      .where('projectId', '=', projectId)
      .executeTakeFirst()
  }

  /** The project's row, locked for this transaction; an empty one is made first if none is. */
  async function lockRow(
    transaction: Transaction<CloudDatabase>,
    projectId: string,
    userId: string
  ): Promise<SpaceRow> {
    const empty = emptySpaceState()
    await transaction
      .insertInto('projectSpace')
      .values({ projectId, state: empty, bytes: empty.byteLength, updatedBy: userId })
      .onConflict((conflict) => conflict.column('projectId').doNothing())
      .execute()
    return transaction
      .selectFrom('projectSpace')
      .select(['state', 'bytes', 'epoch'])
      .where('projectId', '=', projectId)
      .forUpdate()
      .executeTakeFirstOrThrow()
  }

  async function writeRow(
    transaction: Transaction<CloudDatabase>,
    projectId: string,
    userId: string,
    state: Uint8Array
  ): Promise<void> {
    await transaction
      .updateTable('projectSpace')
      .set({ state, bytes: state.byteLength, updatedBy: userId, updatedAt: new Date() })
      .where('projectId', '=', projectId)
      .execute()
  }

  return {
    /** What the server holds of the space beyond `stateVector`; every member may read it. */
    async space(userId: string, projectId: string, stateVector?: string): Promise<WorkSpace> {
      const role = await roleIn(userId, projectId)
      const row = await readRow(database, projectId)
      const state = row?.state ?? emptySpaceState()
      const epoch = row?.epoch ?? 0
      const editor = contentRoleCan(role, { document: ['edit'] })
      return {
        update: fromUint8Array(spaceDiff(state, stateVector ? toUint8Array(stateVector) : null)),
        stateVector: fromUint8Array(spaceStateVector(state)),
        epoch,
        role,
        room: editor
          ? {
              id: workSpaceRoomId(projectId, epoch),
              key: await spaceRoomKey(options.authSecret, projectId, epoch)
            }
          : null,
        bytes: state.byteLength
      }
    },

    /** Merges an editor's update into the space; previews and updates past the cap are refused. */
    async push(
      userId: string,
      projectId: string,
      input: { update: string; epoch: number }
    ): Promise<PushedWorkSpace> {
      await requireEditor(userId, projectId)
      return database.transaction().execute(async (transaction) => {
        const row = await lockRow(transaction, projectId, userId)
        if (input.epoch !== row.epoch) throw new WorkSpaceRefusedError('epoch')
        const merged = mergeSpaceUpdate(row.state, toUint8Array(input.update))
        if (merged.kind !== 'merged') throw new WorkSpaceRefusedError(merged.kind)
        await writeRow(transaction, projectId, userId, merged.state)
        return {
          stateVector: fromUint8Array(spaceStateVector(merged.state)),
          bytes: merged.state.byteLength
        }
      })
    },

    /** Compare-and-set on a run's claim, for an editor taking a run its runner left. */
    async claim(
      userId: string,
      projectId: string,
      taskId: string,
      input: ClaimWorkTaskInput
    ): Promise<WorkTaskClaim> {
      await requireEditor(userId, projectId)
      return database.transaction().execute(async (transaction) => {
        const row = await lockRow(transaction, projectId, userId)
        const result = claimInSpace(
          row.state,
          {
            taskId,
            runId: input.runId,
            claim: { user: userId, device: input.device, at: now() },
            expected: input.expected
          },
          toUint8Array(input.stateVector)
        )
        if (result.state !== row.state) {
          await writeRow(transaction, projectId, userId, result.state)
        }
        return { won: result.won, claim: result.claim, update: fromUint8Array(result.update) }
      })
    }
  }
}

export type WorkService = ReturnType<typeof createWorkService>
