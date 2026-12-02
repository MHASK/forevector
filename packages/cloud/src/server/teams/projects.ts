import type {
  AccessRole,
  CreateProjectInput,
  ProjectMembers,
  ProjectSummary,
  UpdateProjectInput
} from '#cloud/contract'
import type { CloudDatabase } from '#cloud/server/db'
import { pick } from 'es-toolkit'
import type { Kysely } from 'kysely'

import { teamRoleIn } from './access'
import { recordWorkspaceEvent } from './audit'
import { TeamForbiddenError, TeamNotEmptyError, TeamNotFoundError } from './errors'
import {
  advanceCollaborationEpochs,
  dateString,
  groupSizes,
  narrows,
  peopleOf,
  requireGroupIn,
  requireProject,
  requireTeam,
  requireWorkspaceMember
} from './scope'
import { projectSummaryOf } from './teams'

/** Forevector: the projects of a team, and who is given a role over each beyond the team's. */
export function createProjectsService(database: Kysely<CloudDatabase>) {
  async function summary(userId: string, projectId: string): Promise<ProjectSummary> {
    const { project, access } = await requireProject(database, userId, projectId, 'see')
    return projectSummaryOf(project, access)
  }

  return {
    summary,

    /** Starts a project in a team, which its maker administers; a team editor or more may. */
    async create(userId: string, teamId: string, input: CreateProjectInput) {
      const { team, access } = await requireTeam(database, userId, teamId, 'see')
      const role = teamRoleIn(access, teamId)
      if (role !== 'admin' && role !== 'editor') throw new TeamForbiddenError()
      const id = crypto.randomUUID()
      await database.transaction().execute(async (transaction) => {
        await transaction
          .insertInto('project')
          .values({
            id,
            workspaceId: team.workspaceId,
            teamId,
            name: input.name,
            description: input.description || null,
            createdBy: userId
          })
          .execute()
        await transaction
          .insertInto('projectMember')
          .values({ projectId: id, userId, role: 'admin' })
          .execute()
        await recordWorkspaceEvent(transaction, {
          workspaceId: team.workspaceId,
          actorId: userId,
          action: 'project.created',
          target: { kind: 'project', id, name: input.name },
          after: { name: input.name, teamId, team: team.name }
        })
      })
      return summary(userId, id)
    },

    async update(userId: string, projectId: string, input: UpdateProjectInput) {
      const { project } = await requireProject(database, userId, projectId, 'manage')
      const changes = {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.description !== undefined && { description: input.description || null })
      }
      const changed = (Object.keys(changes) as (keyof typeof changes)[]).filter(
        (key) => changes[key] !== project[key]
      )
      if (changed.length > 0) {
        await database.transaction().execute(async (transaction) => {
          await transaction
            .updateTable('project')
            .set({ ...changes, updatedAt: new Date() })
            .where('id', '=', projectId)
            .execute()
          await recordWorkspaceEvent(transaction, {
            workspaceId: project.workspaceId,
            actorId: userId,
            action: 'project.updated',
            target: { kind: 'project', id: projectId, name: changes.name ?? project.name },
            before: pick(project, changed),
            after: pick(changes, changed)
          })
        })
      }
      return summary(userId, projectId)
    },

    /** Deletes a project once no file is filed under it, live or in Trash. */
    async remove(userId: string, projectId: string): Promise<void> {
      const { project } = await requireProject(database, userId, projectId, 'manage')
      await database.transaction().execute(async (transaction) => {
        const documents = await transaction
          .selectFrom('document')
          .select('deletedAt')
          .where('projectId', '=', projectId)
          .execute()
        if (documents.some((document) => document.deletedAt === null)) {
          throw new TeamNotEmptyError('documents')
        }
        if (documents.length > 0) throw new TeamNotEmptyError('pending-cleanup')
        await transaction.deleteFrom('project').where('id', '=', projectId).execute()
        await recordWorkspaceEvent(transaction, {
          workspaceId: project.workspaceId,
          actorId: userId,
          action: 'project.deleted',
          target: { kind: 'project', id: projectId, name: project.name },
          before: { name: project.name, teamId: project.teamId }
        })
      })
    },

    /** Who is given a role over the project beyond what their team role gives. */
    async members(userId: string, projectId: string): Promise<ProjectMembers> {
      await requireProject(database, userId, projectId, 'see')
      const members = await database
        .selectFrom('projectMember')
        .select(['userId', 'role', 'createdAt'])
        .where('projectId', '=', projectId)
        .orderBy('createdAt')
        .execute()
      const groups = await database
        .selectFrom('projectGroup')
        .innerJoin('userGroup', 'userGroup.id', 'projectGroup.groupId')
        .select([
          'projectGroup.groupId',
          'userGroup.name',
          'projectGroup.role',
          'projectGroup.createdAt'
        ])
        .where('projectGroup.projectId', '=', projectId)
        .orderBy('userGroup.name')
        .execute()
      const people = await peopleOf(
        database,
        members.map((member) => member.userId)
      )
      const sizes = await groupSizes(
        database,
        groups.map((group) => group.groupId)
      )
      return {
        members: members.flatMap((member) => {
          const person = people.get(member.userId)
          return person
            ? [{ ...person, role: member.role, addedAt: dateString(member.createdAt) }]
            : []
        }),
        groups: groups.map((group) => ({
          groupId: group.groupId,
          name: group.name,
          memberCount: sizes.get(group.groupId) ?? 0,
          role: group.role,
          addedAt: dateString(group.createdAt)
        }))
      }
    },

    async putMember(userId: string, projectId: string, memberId: string, role: AccessRole) {
      const { project } = await requireProject(database, userId, projectId, 'manage')
      await requireWorkspaceMember(database, project.workspaceId, memberId)
      await database.transaction().execute(async (transaction) => {
        const before = await transaction
          .selectFrom('projectMember')
          .select('role')
          .where('projectId', '=', projectId)
          .where('userId', '=', memberId)
          .executeTakeFirst()
        await transaction
          .insertInto('projectMember')
          .values({ projectId, userId: memberId, role })
          .onConflict((conflict) => conflict.columns(['projectId', 'userId']).doUpdateSet({ role }))
          .execute()
        if (narrows(before?.role, role)) {
          await advanceCollaborationEpochs(transaction, { projectId })
        }
        if (before?.role === role) return
        await recordWorkspaceEvent(transaction, {
          workspaceId: project.workspaceId,
          actorId: userId,
          action: 'project.member_set',
          target: { kind: 'project', id: projectId, name: project.name },
          before: before ? { userId: memberId, role: before.role } : null,
          after: { userId: memberId, role }
        })
      })
    },

    /** Takes someone's role over the project away; anyone may give up their own. */
    async removeMember(userId: string, projectId: string, memberId: string): Promise<void> {
      const { project } = await requireProject(
        database,
        userId,
        projectId,
        memberId === userId ? 'see' : 'manage'
      )
      await database.transaction().execute(async (transaction) => {
        const removed = await transaction
          .deleteFrom('projectMember')
          .where('projectId', '=', projectId)
          .where('userId', '=', memberId)
          .returning('role')
          .executeTakeFirst()
        if (!removed) throw new TeamNotFoundError()
        await advanceCollaborationEpochs(transaction, { projectId })
        await recordWorkspaceEvent(transaction, {
          workspaceId: project.workspaceId,
          actorId: userId,
          action: 'project.member_removed',
          target: { kind: 'project', id: projectId, name: project.name },
          before: { userId: memberId, role: removed.role }
        })
      })
    },

    async putGroup(userId: string, projectId: string, groupId: string, role: AccessRole) {
      const { project } = await requireProject(database, userId, projectId, 'manage')
      const group = await requireGroupIn(database, project.workspaceId, groupId)
      await database.transaction().execute(async (transaction) => {
        const before = await transaction
          .selectFrom('projectGroup')
          .select('role')
          .where('projectId', '=', projectId)
          .where('groupId', '=', groupId)
          .executeTakeFirst()
        await transaction
          .insertInto('projectGroup')
          .values({ projectId, groupId, role })
          .onConflict((conflict) =>
            conflict.columns(['projectId', 'groupId']).doUpdateSet({ role })
          )
          .execute()
        if (narrows(before?.role, role)) {
          await advanceCollaborationEpochs(transaction, { projectId })
        }
        if (before?.role === role) return
        await recordWorkspaceEvent(transaction, {
          workspaceId: project.workspaceId,
          actorId: userId,
          action: 'project.group_set',
          target: { kind: 'project', id: projectId, name: project.name },
          before: before ? { groupId, group: group.name, role: before.role } : null,
          after: { groupId, group: group.name, role }
        })
      })
    },

    async removeGroup(userId: string, projectId: string, groupId: string): Promise<void> {
      const { project } = await requireProject(database, userId, projectId, 'manage')
      const group = await requireGroupIn(database, project.workspaceId, groupId)
      await database.transaction().execute(async (transaction) => {
        const removed = await transaction
          .deleteFrom('projectGroup')
          .where('projectId', '=', projectId)
          .where('groupId', '=', groupId)
          .returning('role')
          .executeTakeFirst()
        if (!removed) throw new TeamNotFoundError()
        await advanceCollaborationEpochs(transaction, { projectId })
        await recordWorkspaceEvent(transaction, {
          workspaceId: project.workspaceId,
          actorId: userId,
          action: 'project.group_removed',
          target: { kind: 'project', id: projectId, name: project.name },
          before: { groupId, group: group.name, role: removed.role }
        })
      })
    }
  }
}

export type ProjectsService = ReturnType<typeof createProjectsService>
