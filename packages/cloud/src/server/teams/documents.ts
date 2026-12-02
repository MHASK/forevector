import type { DocumentGroupGrant, DocumentPermission } from '#cloud/contract'
import type { CloudDatabase } from '#cloud/server/db'
import { resolveDocumentAccess } from '#cloud/server/documents/access'
import { DocumentForbiddenError, DocumentNotFoundError } from '#cloud/server/documents/errors'
import type { Kysely, Transaction } from 'kysely'

import { canCreateIn } from './access'
import { recordWorkspaceEvent } from './audit'
import { TeamForbiddenError, TeamNotFoundError } from './errors'
import { dateString, groupSizes, narrows, requireGroupIn, requireWorkspace } from './scope'

type DocumentRecord = {
  id: string
  workspaceId: string
  name: string
  projectId: string | null
  libraryWorkspaceWide: boolean
}

async function findLiveDocument(
  database: Kysely<CloudDatabase> | Transaction<CloudDatabase>,
  documentId: string
): Promise<DocumentRecord> {
  const document = await database
    .selectFrom('document')
    .select(['id', 'workspaceId', 'name', 'projectId', 'libraryWorkspaceWide'])
    .where('id', '=', documentId)
    .where('deletedAt', 'is', null)
    .where('disabledAt', 'is', null)
    .executeTakeFirst()
  if (!document) throw new DocumentNotFoundError()
  return document
}

/** The file, when the person may share it, as everything here asks. */
async function requireSharing(
  database: Kysely<CloudDatabase>,
  userId: string,
  documentId: string,
  edit = false
): Promise<DocumentRecord> {
  const access = await resolveDocumentAccess(database, userId, documentId)
  if (!access) throw new DocumentNotFoundError()
  if (!access.canManageSharing || (edit && access.permission !== 'edit')) {
    throw new DocumentForbiddenError()
  }
  return findLiveDocument(database, documentId)
}

async function advanceEpoch(database: Transaction<CloudDatabase>, documentId: string) {
  await database
    .updateTable('document')
    .set({ collaborationEpoch: (expression) => expression('collaborationEpoch', '+', 1) })
    .where('id', '=', documentId)
    .execute()
}

/**
 * Forevector: where a file is filed, which groups it is shared with, and who sees the library
 * published from it.
 */
export function createTeamDocumentsService(database: Kysely<CloudDatabase>) {
  return {
    /**
     * Files a document under a project, or back among the workspace's drafts with null. The person
     * must be able to edit and share it, and to add files where it goes. Who reaches it changes, so
     * its live room starts over.
     */
    async move(userId: string, documentId: string, projectId: string | null): Promise<void> {
      const document = await requireSharing(database, userId, documentId, true)
      if (document.projectId === projectId) return
      const access = await requireWorkspace(database, userId, document.workspaceId)
      const project = projectId
        ? await database
            .selectFrom('project')
            .select(['id', 'name'])
            .where('id', '=', projectId)
            .where('workspaceId', '=', document.workspaceId)
            .executeTakeFirst()
        : null
      if (projectId && !project) throw new TeamNotFoundError()
      if (!canCreateIn(access, projectId)) throw new TeamForbiddenError()
      await database.transaction().execute(async (transaction) => {
        await transaction
          .updateTable('document')
          .set({ projectId, updatedAt: new Date() })
          .where('id', '=', documentId)
          .execute()
        await advanceEpoch(transaction, documentId)
        await recordWorkspaceEvent(transaction, {
          workspaceId: document.workspaceId,
          actorId: userId,
          action: 'document.moved',
          target: { kind: 'document', id: documentId, name: document.name },
          before: { projectId: document.projectId },
          after: { projectId, project: project?.name ?? null }
        })
      })
    },

    async groups(userId: string, documentId: string): Promise<DocumentGroupGrant[]> {
      await requireSharing(database, userId, documentId)
      const rows = await database
        .selectFrom('documentGroupGrant')
        .innerJoin('userGroup', 'userGroup.id', 'documentGroupGrant.groupId')
        .select([
          'documentGroupGrant.groupId',
          'userGroup.name',
          'documentGroupGrant.permission',
          'documentGroupGrant.createdAt'
        ])
        .where('documentGroupGrant.documentId', '=', documentId)
        .orderBy('userGroup.name')
        .execute()
      const sizes = await groupSizes(
        database,
        rows.map((row) => row.groupId)
      )
      return rows.map((row) => ({
        groupId: row.groupId,
        name: row.name,
        memberCount: sizes.get(row.groupId) ?? 0,
        permission: row.permission,
        createdAt: dateString(row.createdAt)
      }))
    },

    /** Shares a file with a group of its workspace, or changes what the group may do with it. */
    async putGroup(
      userId: string,
      documentId: string,
      groupId: string,
      permission: DocumentPermission
    ): Promise<void> {
      const document = await requireSharing(database, userId, documentId)
      const group = await requireGroupIn(database, document.workspaceId, groupId)
      await database.transaction().execute(async (transaction) => {
        const before = await transaction
          .selectFrom('documentGroupGrant')
          .select('permission')
          .where('documentId', '=', documentId)
          .where('groupId', '=', groupId)
          .executeTakeFirst()
        await transaction
          .insertInto('documentGroupGrant')
          .values({ documentId, groupId, permission, createdBy: userId })
          .onConflict((conflict) =>
            conflict.columns(['documentId', 'groupId']).doUpdateSet({ permission })
          )
          .execute()
        if (narrows(before?.permission, permission)) await advanceEpoch(transaction, documentId)
        if (before?.permission === permission) return
        await recordWorkspaceEvent(transaction, {
          workspaceId: document.workspaceId,
          actorId: userId,
          action: 'document.group_grant_set',
          target: { kind: 'document', id: documentId, name: document.name },
          before: before ? { groupId, group: group.name, permission: before.permission } : null,
          after: { groupId, group: group.name, permission }
        })
      })
    },

    async removeGroup(userId: string, documentId: string, groupId: string): Promise<void> {
      const document = await requireSharing(database, userId, documentId)
      const group = await requireGroupIn(database, document.workspaceId, groupId)
      await database.transaction().execute(async (transaction) => {
        const removed = await transaction
          .deleteFrom('documentGroupGrant')
          .where('documentId', '=', documentId)
          .where('groupId', '=', groupId)
          .returning('permission')
          .executeTakeFirst()
        if (!removed) throw new DocumentNotFoundError()
        await advanceEpoch(transaction, documentId)
        await recordWorkspaceEvent(transaction, {
          workspaceId: document.workspaceId,
          actorId: userId,
          action: 'document.group_grant_revoked',
          target: { kind: 'document', id: documentId, name: document.name },
          before: { groupId, group: group.name, permission: removed.permission }
        })
      })
    },

    /**
     * Shares the library published from a team's file with the whole workspace, or keeps it to the
     * team. A draft's library is the workspace's either way.
     */
    async setLibraryVisibility(
      userId: string,
      documentId: string,
      workspaceWide: boolean
    ): Promise<void> {
      const document = await requireSharing(database, userId, documentId)
      if (document.libraryWorkspaceWide === workspaceWide) return
      await database.transaction().execute(async (transaction) => {
        await transaction
          .updateTable('document')
          .set({ libraryWorkspaceWide: workspaceWide })
          .where('id', '=', documentId)
          .execute()
        await recordWorkspaceEvent(transaction, {
          workspaceId: document.workspaceId,
          actorId: userId,
          action: 'library.visibility_changed',
          target: { kind: 'library', id: documentId, name: document.name },
          before: { workspaceWide: document.libraryWorkspaceWide },
          after: { workspaceWide }
        })
      })
    }
  }
}

export type TeamDocumentsService = ReturnType<typeof createTeamDocumentsService>
