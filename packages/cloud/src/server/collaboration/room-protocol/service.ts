import {
  LATEST_ROOM_PROTOCOL,
  type DocumentDownload,
  type RoomProtocolReadiness,
  type RoomProtocolState,
  type RoomProtocolUpgrade
} from '#cloud/contract'
import type { CloudDatabase } from '#cloud/server/db'
import { canEditDocument, resolveDocumentAccess } from '#cloud/server/documents/access'
import {
  DocumentConflictError,
  DocumentForbiddenError,
  DocumentNotFoundError
} from '#cloud/server/documents/errors'
import { DOWNLOAD_LIFETIME_MS, revisionImageDownloads } from '#cloud/server/documents/images'
import { workspaceRole } from '#cloud/server/documents/repository'
import { documentSummary, getDocumentSummaryRow } from '#cloud/server/documents/summary'
import { logCloud, loggedError } from '#cloud/server/logging'
import type { ObjectStore } from '#cloud/server/objects'
import { recordWorkspaceEvent } from '#cloud/server/teams/audit'
import type { Kysely } from 'kysely'

import { RoomProtocolOutdatedError, RoomProtocolUnavailableError } from './errors'

const DAY_MS = 24 * 60 * 60_000

/** How long an editor seen on an older room protocol holds its workspace's files back. */
export const RECENT_ROOM_CLIENT_DAYS = 14

/** How often one member's editors on one protocol are written down again, at most. */
const NOTE_INTERVAL_MS = 60 * 60_000

export type RoomProtocolServiceOptions = {
  /** Whether files may move to room protocol 2 (`roomProtocolV2`). */
  enabled: boolean
  /**
   * Whether a workspace's files wait to move until no editor on an older protocol opened them
   * lately (`ready`). Off, the server's minimum editor version keeps older editors out instead.
   */
  waitForEditors?: boolean
  /** Ends a moved document's live rooms, so everyone in them reopens it on its new protocol. */
  onMoved?: (documentId: string) => void
  now?: () => Date
}

/** How an editor opens a file's room: the file's protocol, and whether it may move the file up. */
export type RoomAdmission = { roomProtocol: number; upgrade: boolean }

/**
 * Which room protocol each team file's live room uses (`#cloud/contract`'s
 * `room-protocol.ts`), and the gate that keeps editors on older protocols out of rooms they would
 * break. A file starts on protocol 1. It moves to 2 when an editor on 2 saved it and asks and the
 * deployment allows it (with `waitForEditors`, once every editor its workspace saw in the last
 * `RECENT_ROOM_CLIENT_DAYS` opens 2, or an administrator said so). The move starts a new
 * collaboration epoch and ends the old room, so its peers reopen the file.
 */
export function createRoomProtocolService(
  database: Kysely<CloudDatabase>,
  objects: ObjectStore,
  options: RoomProtocolServiceOptions
) {
  const now = options.now ?? (() => new Date())
  const waits = options.waitForEditors ?? false

  async function fileOf(documentId: string) {
    return database
      .selectFrom('document')
      .select(['workspaceId', 'roomProtocol', 'collaborationEpoch', 'currentRevisionId'])
      .where('id', '=', documentId)
      .executeTakeFirst()
  }

  /** Writes down that `userId` opened a workspace's file with an editor on `protocol`. */
  async function note(workspaceId: string, userId: string, protocol: number): Promise<void> {
    const at = now()
    await database
      .insertInto('workspaceRoomClient')
      .values({ workspaceId, userId, roomProtocol: protocol, lastSeenAt: at })
      .onConflict((conflict) =>
        conflict
          .columns(['workspaceId', 'userId', 'roomProtocol'])
          .doUpdateSet({ lastSeenAt: at })
          .where('workspaceRoomClient.lastSeenAt', '<', new Date(at.getTime() - NOTE_INTERVAL_MS))
      )
      .execute()
  }

  /**
   * Whether the workspace's files may move to protocol 2: the deployment allows it, and no editor
   * on an older protocol opened them lately, or since an administrator said they may.
   */
  async function ready(
    workspaceId: string,
    executor: Kysely<CloudDatabase> = database
  ): Promise<boolean> {
    if (!options.enabled) return false
    if (!waits) return true
    const workspace = await executor
      .selectFrom('workspace')
      .select('roomProtocolReadyAt')
      .where('id', '=', workspaceId)
      .executeTakeFirst()
    if (!workspace) return false
    const recent = now().getTime() - RECENT_ROOM_CLIENT_DAYS * DAY_MS
    const forced = workspace.roomProtocolReadyAt?.getTime() ?? 0
    const older = await executor
      .selectFrom('workspaceRoomClient')
      .select('userId')
      .where('workspaceId', '=', workspaceId)
      .where('roomProtocol', '<', 2)
      .where('lastSeenAt', '>', new Date(Math.max(recent, forced)))
      .limit(1)
      .executeTakeFirst()
    return older === undefined
  }

  /** Refuses an editor on `protocol` a file whose room uses a newer one. */
  function refuse(file: { roomProtocol: number } | undefined, protocol: number): void {
    if (file && file.roomProtocol > protocol) throw new RoomProtocolOutdatedError(file.roomProtocol)
  }

  return {
    ready,

    /**
     * Lets an editor on `protocol` open a document whose access its caller checked, writing down
     * the protocol it opened the workspace's files with; refuses it when the file's room uses a
     * newer one. Says whether the editor may move the file to its own protocol.
     */
    async admit(documentId: string, userId: string, protocol: number): Promise<RoomAdmission> {
      const file = await fileOf(documentId)
      if (!file) return { roomProtocol: 1, upgrade: false }
      await note(file.workspaceId, userId, Math.min(protocol, LATEST_ROOM_PROTOCOL))
      refuse(file, protocol)
      const upgrade =
        file.roomProtocol < protocol && protocol >= 2 && (await ready(file.workspaceId))
      return { roomProtocol: file.roomProtocol, upgrade }
    },

    /** Refuses an editor on `protocol` a document, as through a share link, without noting it. */
    async admitGuest(documentId: string, protocol: number): Promise<RoomAdmission> {
      const file = await fileOf(documentId)
      refuse(file, protocol)
      return { roomProtocol: file?.roomProtocol ?? 1, upgrade: false }
    },

    /**
     * Refuses a write to a document from an editor on an older protocol than its room, as a save
     * would be from an editor that never saw the room's edits. A document the person can't read
     * answers as its route would, so the refusal says nothing of files they can't see.
     */
    async refuseWrite(userId: string, documentId: string, protocol: number): Promise<void> {
      const file = await fileOf(documentId)
      if (!file || file.roomProtocol <= protocol) return
      if (await resolveDocumentAccess(database, userId, documentId)) refuse(file, protocol)
    },

    /** As `refuseWrite`, for the upload a save commits. */
    async refuseUpload(userId: string, uploadId: string, protocol: number): Promise<void> {
      const upload = await database
        .selectFrom('upload')
        .select('documentId')
        .where('id', '=', uploadId)
        .executeTakeFirst()
      if (upload?.documentId) await this.refuseWrite(userId, upload.documentId, protocol)
    },

    /**
     * Moves a document's room to `request.roomProtocol` in a new collaboration epoch, for an editor
     * on that protocol that may edit it and just saved `request.revisionId`, so the stored file
     * holds everything the old room did. The old room's saved state goes, as a restore's does.
     *
     * Editors on 2 ask on opening a file on 1, after saving the room's document; `onMoved` ends
     * the old room, whose peers reopen the file on 2.
     */
    async upgrade(
      userId: string,
      documentId: string,
      request: RoomProtocolUpgrade,
      protocol: number
    ): Promise<RoomProtocolState> {
      const access = await resolveDocumentAccess(database, userId, documentId)
      if (!access) throw new DocumentNotFoundError()
      if (!canEditDocument(access)) throw new DocumentForbiddenError()
      if (protocol < request.roomProtocol) throw new RoomProtocolUnavailableError()
      const moved = await database.transaction().execute(async (transaction) => {
        const file = await transaction
          .selectFrom('document')
          .select(['workspaceId', 'roomProtocol', 'collaborationEpoch', 'currentRevisionId'])
          .where('id', '=', documentId)
          .forUpdate()
          .executeTakeFirst()
        if (!file) throw new DocumentNotFoundError()
        if (file.roomProtocol >= request.roomProtocol) {
          return { roomProtocol: 2 as const, roomEpoch: file.collaborationEpoch, moved: false }
        }
        if (file.currentRevisionId !== request.revisionId) throw new DocumentConflictError()
        if (!(await ready(file.workspaceId, transaction))) throw new RoomProtocolUnavailableError()
        const roomEpoch = file.collaborationEpoch + 1
        await transaction
          .updateTable('document')
          .set({ roomProtocol: request.roomProtocol, collaborationEpoch: roomEpoch })
          .where('id', '=', documentId)
          .execute()
        await transaction
          .deleteFrom('documentRoomUpdate')
          .where('documentId', '=', documentId)
          .execute()
        await transaction
          .deleteFrom('documentRoomSnapshot')
          .where('documentId', '=', documentId)
          .execute()
        return { roomProtocol: request.roomProtocol, roomEpoch, moved: true }
      })
      if (!moved.moved) return moved
      // The move stands whatever the hook does; a stale ticket is still turned away by its epoch.
      try {
        options.onMoved?.(documentId)
      } catch (error) {
        logCloud('error', 'Ending the rooms of a moved document failed', {
          error: loggedError(error)
        })
      }
      return { roomProtocol: moved.roomProtocol, roomEpoch: moved.roomEpoch }
    },

    /**
     * Lets a workspace's files move to protocol 2 although editors on older ones opened them
     * lately, for its administrators, and writes it to the workspace's audit log.
     */
    async markReady(userId: string, workspaceId: string): Promise<RoomProtocolReadiness> {
      const role = await workspaceRole(database, userId, workspaceId)
      if (!role) throw new DocumentNotFoundError()
      if (role !== 'admin') throw new DocumentForbiddenError()
      const readyAt = now()
      await database.transaction().execute(async (transaction) => {
        const before = await transaction
          .selectFrom('workspace')
          .select('roomProtocolReadyAt')
          .where('id', '=', workspaceId)
          .forUpdate()
          .executeTakeFirstOrThrow()
        await transaction
          .updateTable('workspace')
          .set({ roomProtocolReadyAt: readyAt })
          .where('id', '=', workspaceId)
          .execute()
        await recordWorkspaceEvent(transaction, {
          workspaceId,
          actorId: userId,
          action: 'room_protocol.readied',
          target: { kind: 'workspace', id: workspaceId },
          before: before.roomProtocolReadyAt
            ? { readyAt: before.roomProtocolReadyAt.toISOString() }
            : null,
          after: { readyAt: readyAt.toISOString() }
        })
      })
      return { readyAt: readyAt.toISOString() }
    },

    /**
     * A stored revision of a document by its file's checksum, for someone who may read the
     * document: the newest revision whose file has that checksum.
     */
    async revisionByChecksum(
      userId: string,
      documentId: string,
      checksum: string
    ): Promise<DocumentDownload> {
      const access = await resolveDocumentAccess(database, userId, documentId)
      const row = access ? await getDocumentSummaryRow(database, documentId) : undefined
      if (!row) throw new DocumentNotFoundError()
      const revision = await database
        .selectFrom('documentRevision')
        .innerJoin('storageObject', 'storageObject.id', 'documentRevision.storageObjectId')
        .select([
          'documentRevision.id as revisionId',
          'storageObject.objectKey',
          'storageObject.byteSize',
          'storageObject.checksum',
          'storageObject.contentType',
          'documentRevision.coverChecksum'
        ])
        .where('documentRevision.documentId', '=', documentId)
        .where('storageObject.checksum', '=', checksum)
        .orderBy('documentRevision.createdAt', 'desc')
        .limit(1)
        .executeTakeFirst()
      if (!revision) throw new DocumentNotFoundError()
      const file = await fileOf(documentId)
      const expiresAt = new Date(Date.now() + DOWNLOAD_LIFETIME_MS)
      return {
        document: documentSummary(row),
        revisionId: revision.revisionId,
        byteSize: Number(revision.byteSize),
        checksum: revision.checksum,
        contentType: revision.contentType,
        download: await objects.createDownload({ key: revision.objectKey, expiresAt }),
        images: await revisionImageDownloads(database, objects, revision.revisionId, expiresAt),
        cover: revision.coverChecksum,
        roomProtocol: file?.roomProtocol === 2 ? 2 : 1
      }
    }
  }
}

export type RoomProtocolService = ReturnType<typeof createRoomProtocolService>
