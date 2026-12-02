import type { StarredItem, StarTarget } from '#cloud/contract'
import type { CloudDatabase } from '#cloud/server/db'
import { DocumentNotFoundError } from '#cloud/server/documents/errors'
import type { Kysely } from 'kysely'

import {
  documentAccessFacts,
  documentGrantsFrom,
  factsFor,
  grantsAllow,
  loadWorkspaceAccess,
  projectContentRole,
  type DocumentAccessFacts
} from './access'
import { dateString, managesProject, requireProject } from './scope'

/** Whether the person can open the file now. */
function opens(facts: DocumentAccessFacts | undefined): boolean {
  return facts !== undefined && grantsAllow(documentGrantsFrom(facts), { document: ['read'] })
}

/**
 * Forevector: the files and projects a person starred, for Home's Starred list. A star is the
 * person's own; it outlives losing access, but the list leaves out what they can no longer open,
 * and anything in Trash; either shows again once it is back.
 */
export function createStarsService(database: Kysely<CloudDatabase>) {
  /** The workspace of a live file the person can open; not found for any other. */
  async function openableWorkspace(userId: string, documentId: string): Promise<string> {
    if (!opens(await documentAccessFacts(database, userId, documentId))) {
      throw new DocumentNotFoundError()
    }
    const document = await database
      .selectFrom('document')
      .select('workspaceId')
      .where('id', '=', documentId)
      .executeTakeFirstOrThrow()
    return document.workspaceId
  }

  return {
    async list(userId: string, workspaceId: string): Promise<StarredItem[]> {
      const access = await loadWorkspaceAccess(database, userId, workspaceId)
      const documents = await database
        .selectFrom('star')
        .innerJoin('document', 'document.id', 'star.documentId')
        .select([
          'document.id',
          'document.workspaceId',
          'document.name',
          'document.kind',
          'document.projectId',
          'document.createdBy',
          'document.updatedAt',
          'star.createdAt as starredAt'
        ])
        .where('star.userId', '=', userId)
        .where('star.workspaceId', '=', workspaceId)
        .where('document.deletedAt', 'is', null)
        .where('document.purgedAt', 'is', null)
        .where('document.disabledAt', 'is', null)
        .execute()
      const items: StarredItem[] = []
      for (const document of documents) {
        // A member's access was read once; anyone else reaches a file only through its grants.
        const facts = access
          ? factsFor(access, document)
          : await documentAccessFacts(database, userId, document.id)
        if (!opens(facts)) continue
        items.push({
          type: 'document',
          id: document.id,
          workspaceId: document.workspaceId,
          name: document.name,
          kind: document.kind,
          projectId: document.projectId,
          updatedAt: dateString(document.updatedAt),
          starredAt: dateString(document.starredAt)
        })
      }
      if (access) {
        const projects = await database
          .selectFrom('star')
          .innerJoin('project', 'project.id', 'star.projectId')
          .select([
            'project.id',
            'project.workspaceId',
            'project.teamId',
            'project.name',
            'project.description',
            'project.createdAt',
            'project.updatedAt',
            'star.createdAt as starredAt'
          ])
          .where('star.userId', '=', userId)
          .where('star.workspaceId', '=', workspaceId)
          .execute()
        for (const project of projects) {
          if (!managesProject(access, project) && projectContentRole(access, project.id) === null)
            continue
          items.push({
            type: 'project',
            id: project.id,
            workspaceId: project.workspaceId,
            teamId: project.teamId,
            name: project.name,
            updatedAt: dateString(project.updatedAt),
            starredAt: dateString(project.starredAt)
          })
        }
      }
      return items.toSorted((a, b) => b.starredAt.localeCompare(a.starredAt))
    },

    /** Stars a file the person can open, or a project they see; again, it changes nothing. */
    async star(userId: string, target: StarTarget): Promise<void> {
      const workspaceId =
        target.type === 'document'
          ? await openableWorkspace(userId, target.id)
          : (await requireProject(database, userId, target.id, 'see')).project.workspaceId
      await database
        .insertInto('star')
        .values({
          id: crypto.randomUUID(),
          userId,
          workspaceId,
          documentId: target.type === 'document' ? target.id : null,
          projectId: target.type === 'project' ? target.id : null
        })
        .onConflict((conflict) => conflict.doNothing())
        .execute()
    },

    async unstar(userId: string, target: StarTarget): Promise<void> {
      await database
        .deleteFrom('star')
        .where('userId', '=', userId)
        .where(target.type === 'document' ? 'documentId' : 'projectId', '=', target.id)
        .execute()
    }
  }
}
