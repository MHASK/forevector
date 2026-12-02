import type {
  AccessRole,
  CreateTeamInput,
  ProjectSummary,
  TeamMembers,
  TeamSummary,
  UpdateTeamInput,
  WorkspaceBrowser
} from '#cloud/contract'
import { workspaceRoleCan } from '#cloud/server/auth/access-control'
import type { CloudDatabase } from '#cloud/server/db'
import { compact, pick } from 'es-toolkit'
import type { Kysely, Transaction } from 'kysely'

import {
  administers,
  documentGrantsFrom,
  factsFor,
  grantsAllow,
  projectContentRole,
  teamRoleIn,
  type WorkspaceAccess
} from './access'
import { recordWorkspaceEvent } from './audit'
import { TeamNotEmptyError, TeamNotFoundError, TeamForbiddenError } from './errors'
import {
  advanceCollaborationEpochs,
  dateString,
  groupSizes,
  managesProject,
  managesTeam,
  narrows,
  peopleOf,
  requireGroupIn,
  requireTeam,
  requireWorkspace,
  requireWorkspaceMember,
  seesTeam,
  type ProjectRecord,
  type TeamRecord
} from './scope'

/** How far each visibility lets a workspace's members in, narrowest last. */
const VISIBILITY_REACH = { open: 2, closed: 1, secret: 0 } as const

export function teamSummaryOf(
  team: TeamRecord,
  access: WorkspaceAccess,
  extra: { memberCount: number; joinRequested: boolean }
): TeamSummary {
  const role = access.teams.get(team.id)?.role ?? null
  const usable = teamRoleIn(access, team.id)
  return {
    id: team.id,
    workspaceId: team.workspaceId,
    name: team.name,
    description: team.description,
    visibility: team.visibility,
    role,
    canManage: usable === 'admin',
    canCreateProjects: usable === 'admin' || usable === 'editor',
    canJoin: role === null && team.visibility === 'open',
    joinRequested: extra.joinRequested,
    memberCount: extra.memberCount,
    createdAt: dateString(team.createdAt),
    updatedAt: dateString(team.updatedAt)
  }
}

export function projectSummaryOf(project: ProjectRecord, access: WorkspaceAccess): ProjectSummary {
  return {
    id: project.id,
    workspaceId: project.workspaceId,
    teamId: project.teamId,
    name: project.name,
    description: project.description,
    role: projectContentRole(access, project.id),
    canManage: managesProject(access, project),
    createdAt: dateString(project.createdAt),
    updatedAt: dateString(project.updatedAt)
  }
}

/** How many people belong to each team directly. */
async function memberCounts(database: Kysely<CloudDatabase>, teamIds: readonly string[]) {
  if (teamIds.length === 0) return new Map<string, number>()
  const rows = await database
    .selectFrom('teamMember')
    .select((expression) => ['teamId', expression.fn.countAll<string>().as('count')])
    .where('teamId', 'in', teamIds)
    .groupBy('teamId')
    .execute()
  return new Map(rows.map((row) => [row.teamId, Number(row.count)]))
}

/** The projects of a workspace whose files the person reaches one by one, through file grants. */
async function projectsWithReachableFiles(
  database: Kysely<CloudDatabase>,
  access: WorkspaceAccess
): Promise<Set<string>> {
  const documents = await database
    .selectFrom('document')
    .select(['id', 'createdBy', 'projectId'])
    .where('workspaceId', '=', access.workspaceId)
    .where('projectId', 'is not', null)
    .where('deletedAt', 'is', null)
    .where('disabledAt', 'is', null)
    .execute()
  return new Set(
    compact(
      documents.map((document) =>
        grantsAllow(documentGrantsFrom(factsFor(access, document)), { document: ['read'] })
          ? document.projectId
          : null
      )
    )
  )
}

/**
 * Takes away everything a person held in a workspace's teams, projects, and groups, as they leave
 * it, so joining again later starts from nothing.
 */
export async function forgetWorkspaceMember(
  database: Transaction<CloudDatabase>,
  workspaceId: string,
  userId: string
): Promise<void> {
  const teams = database.selectFrom('team').select('id').where('workspaceId', '=', workspaceId)
  await database
    .deleteFrom('teamMember')
    .where('userId', '=', userId)
    .where('teamId', 'in', teams)
    .execute()
  await database
    .deleteFrom('teamJoinRequest')
    .where('userId', '=', userId)
    .where('teamId', 'in', teams)
    .execute()
  await database
    .deleteFrom('projectMember')
    .where('userId', '=', userId)
    .where(
      'projectId',
      'in',
      database.selectFrom('project').select('id').where('workspaceId', '=', workspaceId)
    )
    .execute()
  await database
    .deleteFrom('userGroupMember')
    .where('userId', '=', userId)
    .where(
      'groupId',
      'in',
      database.selectFrom('userGroup').select('id').where('workspaceId', '=', workspaceId)
    )
    .execute()
}

export function createTeamsService(database: Kysely<CloudDatabase>) {
  async function summary(userId: string, teamId: string): Promise<TeamSummary> {
    const { team, access } = await requireTeam(database, userId, teamId, 'see')
    const counts = await memberCounts(database, [team.id])
    const request = await database
      .selectFrom('teamJoinRequest')
      .select('userId')
      .where('teamId', '=', team.id)
      .where('userId', '=', userId)
      .executeTakeFirst()
    return teamSummaryOf(team, access, {
      memberCount: counts.get(team.id) ?? 0,
      joinRequested: request !== undefined
    })
  }

  /** Sets someone's role in a team, inside the change's transaction, and logs it. */
  async function setMember(
    transaction: Transaction<CloudDatabase>,
    input: { actorId: string; team: TeamRecord; userId: string; role: AccessRole }
  ): Promise<void> {
    const { team, userId, role } = input
    const before = await transaction
      .selectFrom('teamMember')
      .select('role')
      .where('teamId', '=', team.id)
      .where('userId', '=', userId)
      .executeTakeFirst()
    await transaction
      .insertInto('teamMember')
      .values({ teamId: team.id, userId, role })
      .onConflict((conflict) => conflict.columns(['teamId', 'userId']).doUpdateSet({ role }))
      .execute()
    await transaction
      .deleteFrom('teamJoinRequest')
      .where('teamId', '=', team.id)
      .where('userId', '=', userId)
      .execute()
    if (narrows(before?.role, role)) {
      await advanceCollaborationEpochs(transaction, { teamId: team.id })
    }
    if (before?.role === role) return
    await recordWorkspaceEvent(transaction, {
      workspaceId: team.workspaceId,
      actorId: input.actorId,
      action: 'team.member_set',
      target: { kind: 'team', id: team.id, name: team.name },
      before: before ? { userId, role: before.role } : null,
      after: { userId, role }
    })
  }

  return {
    summary,

    /** The teams and projects the person sees in a workspace, for the file browser. */
    async browse(userId: string, workspaceId: string): Promise<WorkspaceBrowser> {
      const access = await requireWorkspace(database, userId, workspaceId)
      const teams = await database
        .selectFrom('team')
        .select([
          'id',
          'workspaceId',
          'name',
          'description',
          'visibility',
          'createdAt',
          'updatedAt'
        ])
        .where('workspaceId', '=', workspaceId)
        .orderBy('name')
        .execute()
      const projects = await database
        .selectFrom('project')
        .select(['id', 'workspaceId', 'teamId', 'name', 'description', 'createdAt', 'updatedAt'])
        .where('workspaceId', '=', workspaceId)
        .orderBy('name')
        .execute()
      const reachable = await projectsWithReachableFiles(database, access)
      const shownProjects = projects.filter(
        (project) =>
          projectContentRole(access, project.id) !== null ||
          managesProject(access, project) ||
          reachable.has(project.id)
      )
      const teamsWithProjects = new Set(shownProjects.map((project) => project.teamId))
      const shownTeams = teams.filter(
        (team) => seesTeam(access, team) || teamsWithProjects.has(team.id)
      )
      const counts = await memberCounts(
        database,
        shownTeams.map((team) => team.id)
      )
      const requested = new Set(
        (
          await database
            .selectFrom('teamJoinRequest')
            .select('teamId')
            .where('userId', '=', userId)
            .execute()
        ).map((row) => row.teamId)
      )
      return {
        teams: shownTeams.map((team) =>
          teamSummaryOf(team, access, {
            memberCount: counts.get(team.id) ?? 0,
            joinRequested: requested.has(team.id)
          })
        ),
        projects: shownProjects.map((project) => projectSummaryOf(project, access)),
        canCreateTeams: workspaceRoleCan(access.workspaceRole, { document: ['create'] }),
        canManageWorkspace: administers(access)
      }
    },

    /** Starts a team, which its maker administers. */
    async create(userId: string, workspaceId: string, input: CreateTeamInput) {
      const access = await requireWorkspace(database, userId, workspaceId)
      if (!workspaceRoleCan(access.workspaceRole, { document: ['create'] })) {
        throw new TeamForbiddenError()
      }
      const id = crypto.randomUUID()
      await database.transaction().execute(async (transaction) => {
        await transaction
          .insertInto('team')
          .values({
            id,
            workspaceId,
            name: input.name,
            description: input.description || null,
            visibility: input.visibility,
            createdBy: userId
          })
          .execute()
        await transaction
          .insertInto('teamMember')
          .values({ teamId: id, userId, role: 'admin' })
          .execute()
        await recordWorkspaceEvent(transaction, {
          workspaceId,
          actorId: userId,
          action: 'team.created',
          target: { kind: 'team', id, name: input.name },
          after: { name: input.name, visibility: input.visibility }
        })
      })
      return summary(userId, id)
    },

    async update(userId: string, teamId: string, input: UpdateTeamInput) {
      const { team } = await requireTeam(database, userId, teamId, 'manage')
      const changes = {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.description !== undefined && { description: input.description || null }),
        ...(input.visibility !== undefined && { visibility: input.visibility })
      }
      const changed = (Object.keys(changes) as (keyof typeof changes)[]).filter(
        (key) => changes[key] !== team[key]
      )
      if (changed.length > 0) {
        await database.transaction().execute(async (transaction) => {
          await transaction
            .updateTable('team')
            .set({ ...changes, updatedAt: new Date() })
            .where('id', '=', teamId)
            .execute()
          // A narrower visibility can shut people out, so their live rooms end.
          const visibility = input.visibility
          if (visibility && VISIBILITY_REACH[visibility] < VISIBILITY_REACH[team.visibility]) {
            await advanceCollaborationEpochs(transaction, { teamId })
          }
          await recordWorkspaceEvent(transaction, {
            workspaceId: team.workspaceId,
            actorId: userId,
            action: 'team.updated',
            target: { kind: 'team', id: teamId, name: changes.name ?? team.name },
            before: pick(team, changed),
            after: pick(changes, changed)
          })
        })
      }
      return summary(userId, teamId)
    },

    /** Deletes a team and its projects, once no file is filed under any of them. */
    async remove(userId: string, teamId: string): Promise<void> {
      const { team } = await requireTeam(database, userId, teamId, 'manage')
      await database.transaction().execute(async (transaction) => {
        const documents = await transaction
          .selectFrom('document')
          .innerJoin('project', 'project.id', 'document.projectId')
          .select('document.deletedAt')
          .where('project.teamId', '=', teamId)
          .execute()
        if (documents.some((document) => document.deletedAt === null)) {
          throw new TeamNotEmptyError('documents')
        }
        if (documents.length > 0) throw new TeamNotEmptyError('pending-cleanup')
        await transaction.deleteFrom('team').where('id', '=', teamId).execute()
        await recordWorkspaceEvent(transaction, {
          workspaceId: team.workspaceId,
          actorId: userId,
          action: 'team.deleted',
          target: { kind: 'team', id: teamId, name: team.name },
          before: { name: team.name, visibility: team.visibility }
        })
      })
    },

    /** Who is in a team; the people asking to join, for those who manage it. */
    async members(userId: string, teamId: string): Promise<TeamMembers> {
      const { access } = await requireTeam(database, userId, teamId, 'see')
      const members = await database
        .selectFrom('teamMember')
        .select(['userId', 'role', 'createdAt'])
        .where('teamId', '=', teamId)
        .orderBy('createdAt')
        .execute()
      const groups = await database
        .selectFrom('teamGroup')
        .innerJoin('userGroup', 'userGroup.id', 'teamGroup.groupId')
        .select(['teamGroup.groupId', 'userGroup.name', 'teamGroup.role', 'teamGroup.createdAt'])
        .where('teamGroup.teamId', '=', teamId)
        .orderBy('userGroup.name')
        .execute()
      const requests = managesTeam(access, teamId)
        ? await database
            .selectFrom('teamJoinRequest')
            .select(['userId', 'createdAt'])
            .where('teamId', '=', teamId)
            .orderBy('createdAt')
            .execute()
        : []
      const people = await peopleOf(database, [
        ...members.map((member) => member.userId),
        ...requests.map((request) => request.userId)
      ])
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
        })),
        requests: requests.flatMap((request) => {
          const person = people.get(request.userId)
          return person ? [{ ...person, requestedAt: dateString(request.createdAt) }] : []
        })
      }
    },

    /** Gives a member of the workspace a role in the team, or changes the one they have. */
    async putMember(userId: string, teamId: string, memberId: string, role: AccessRole) {
      const { team } = await requireTeam(database, userId, teamId, 'manage')
      await requireWorkspaceMember(database, team.workspaceId, memberId)
      await database
        .transaction()
        .execute((transaction) =>
          setMember(transaction, { actorId: userId, team, userId: memberId, role })
        )
    },

    /** Takes someone out of the team; anyone may leave a team themselves. */
    async removeMember(userId: string, teamId: string, memberId: string): Promise<void> {
      const { team } = await requireTeam(
        database,
        userId,
        teamId,
        memberId === userId ? 'see' : 'manage'
      )
      await database.transaction().execute(async (transaction) => {
        const removed = await transaction
          .deleteFrom('teamMember')
          .where('teamId', '=', teamId)
          .where('userId', '=', memberId)
          .returning('role')
          .executeTakeFirst()
        if (!removed) throw new TeamNotFoundError()
        await advanceCollaborationEpochs(transaction, { teamId })
        await recordWorkspaceEvent(transaction, {
          workspaceId: team.workspaceId,
          actorId: userId,
          action: 'team.member_removed',
          target: { kind: 'team', id: teamId, name: team.name },
          before: { userId: memberId, role: removed.role }
        })
      })
    },

    async putGroup(userId: string, teamId: string, groupId: string, role: AccessRole) {
      const { team } = await requireTeam(database, userId, teamId, 'manage')
      const group = await requireGroupIn(database, team.workspaceId, groupId)
      await database.transaction().execute(async (transaction) => {
        const before = await transaction
          .selectFrom('teamGroup')
          .select('role')
          .where('teamId', '=', teamId)
          .where('groupId', '=', groupId)
          .executeTakeFirst()
        await transaction
          .insertInto('teamGroup')
          .values({ teamId, groupId, role })
          .onConflict((conflict) => conflict.columns(['teamId', 'groupId']).doUpdateSet({ role }))
          .execute()
        if (narrows(before?.role, role)) await advanceCollaborationEpochs(transaction, { teamId })
        if (before?.role === role) return
        await recordWorkspaceEvent(transaction, {
          workspaceId: team.workspaceId,
          actorId: userId,
          action: 'team.group_set',
          target: { kind: 'team', id: teamId, name: team.name },
          before: before ? { groupId, group: group.name, role: before.role } : null,
          after: { groupId, group: group.name, role }
        })
      })
    },

    async removeGroup(userId: string, teamId: string, groupId: string): Promise<void> {
      const { team } = await requireTeam(database, userId, teamId, 'manage')
      const group = await requireGroupIn(database, team.workspaceId, groupId)
      await database.transaction().execute(async (transaction) => {
        const removed = await transaction
          .deleteFrom('teamGroup')
          .where('teamId', '=', teamId)
          .where('groupId', '=', groupId)
          .returning('role')
          .executeTakeFirst()
        if (!removed) throw new TeamNotFoundError()
        await advanceCollaborationEpochs(transaction, { teamId })
        await recordWorkspaceEvent(transaction, {
          workspaceId: team.workspaceId,
          actorId: userId,
          action: 'team.group_removed',
          target: { kind: 'team', id: teamId, name: team.name },
          before: { groupId, group: group.name, role: removed.role }
        })
      })
    },

    /**
     * Joins an open team, as an editor when the person may edit in the workspace and a viewer
     * otherwise, or asks to join a closed one. A secret team is joined by invitation alone.
     */
    async join(userId: string, teamId: string): Promise<TeamSummary> {
      const { team, access } = await requireTeam(database, userId, teamId, 'see')
      if (access.teams.get(teamId)?.role) return summary(userId, teamId)
      if (team.visibility === 'secret' && !administers(access)) throw new TeamForbiddenError()
      if (team.visibility === 'open' || administers(access)) {
        const role = workspaceRoleCan(access.workspaceRole, { document: ['create'] })
          ? 'editor'
          : 'viewer'
        await database
          .transaction()
          .execute((transaction) => setMember(transaction, { actorId: userId, team, userId, role }))
        return summary(userId, teamId)
      }
      await database.transaction().execute(async (transaction) => {
        const inserted = await transaction
          .insertInto('teamJoinRequest')
          .values({ teamId, userId })
          .onConflict((conflict) => conflict.columns(['teamId', 'userId']).doNothing())
          .executeTakeFirst()
        if (inserted.numInsertedOrUpdatedRows === 0n) return
        await recordWorkspaceEvent(transaction, {
          workspaceId: team.workspaceId,
          actorId: userId,
          action: 'team.join_requested',
          target: { kind: 'team', id: teamId, name: team.name },
          after: { userId }
        })
      })
      return summary(userId, teamId)
    },

    async declineRequest(userId: string, teamId: string, requesterId: string): Promise<void> {
      const { team } = await requireTeam(database, userId, teamId, 'manage')
      await database.transaction().execute(async (transaction) => {
        const removed = await transaction
          .deleteFrom('teamJoinRequest')
          .where('teamId', '=', teamId)
          .where('userId', '=', requesterId)
          .executeTakeFirst()
        if (Number(removed.numDeletedRows) === 0) throw new TeamNotFoundError()
        await recordWorkspaceEvent(transaction, {
          workspaceId: team.workspaceId,
          actorId: userId,
          action: 'team.join_declined',
          target: { kind: 'team', id: teamId, name: team.name },
          before: { userId: requesterId }
        })
      })
    }
  }
}

export type TeamsService = ReturnType<typeof createTeamsService>
