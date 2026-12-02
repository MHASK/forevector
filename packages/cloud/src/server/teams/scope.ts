import type { AccessPerson, TeamVisibility } from '#cloud/contract'
import { userIdText } from '#cloud/server/db'
import { uniq } from 'es-toolkit'

import {
  administers,
  capRole,
  loadWorkspaceAccess,
  projectContentRole,
  teamRoleIn,
  type AccessDatabase,
  type WorkspaceAccess
} from './access'
import { TeamForbiddenError, TeamNotFoundError } from './errors'

/** Forevector: finding what a team route names, and whether the person may see or change it. */

export function dateString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

/** The person's access across a workspace they belong to; not found for anyone else. */
export async function requireWorkspace(
  database: AccessDatabase,
  userId: string,
  workspaceId: string
): Promise<WorkspaceAccess> {
  const access = await loadWorkspaceAccess(database, userId, workspaceId)
  if (!access) throw new TeamNotFoundError()
  return access
}

/** Only the workspace's administrators and its owner may go on. */
export function requireAdministers(access: WorkspaceAccess): void {
  if (!administers(access)) throw new TeamForbiddenError()
}

export type TeamRecord = {
  id: string
  workspaceId: string
  name: string
  description: string | null
  visibility: TeamVisibility
  createdAt: Date | string
  updatedAt: Date | string
}

export async function findTeam(database: AccessDatabase, teamId: string): Promise<TeamRecord> {
  const team = await database
    .selectFrom('team')
    .select(['id', 'workspaceId', 'name', 'description', 'visibility', 'createdAt', 'updatedAt'])
    .where('id', '=', teamId)
    .executeTakeFirst()
  if (!team) throw new TeamNotFoundError()
  return team
}

/**
 * Whether the person sees a team: every team for the workspace's administrators, open and closed
 * ones for every member, and a secret one only for those with a role in it or its projects.
 */
export function seesTeam(access: WorkspaceAccess, team: Pick<TeamRecord, 'id' | 'visibility'>) {
  if (administers(access) || team.visibility !== 'secret') return true
  if (access.teams.get(team.id)?.role) return true
  return [...access.projects.values()].some(
    (project) => project.teamId === team.id && project.role !== null
  )
}

export function managesTeam(access: WorkspaceAccess, teamId: string): boolean {
  return teamRoleIn(access, teamId) === 'admin'
}

/** A team the person sees, or may change with `manage`; one they may not see is not found. */
export async function requireTeam(
  database: AccessDatabase,
  userId: string,
  teamId: string,
  need: 'see' | 'manage'
): Promise<{ team: TeamRecord; access: WorkspaceAccess }> {
  const team = await findTeam(database, teamId)
  const access = await requireWorkspace(database, userId, team.workspaceId)
  if (!seesTeam(access, team)) throw new TeamNotFoundError()
  if (need === 'manage' && !managesTeam(access, team.id)) throw new TeamForbiddenError()
  return { team, access }
}

export type ProjectRecord = {
  id: string
  workspaceId: string
  teamId: string
  name: string
  description: string | null
  createdAt: Date | string
  updatedAt: Date | string
}

export async function findProject(
  database: AccessDatabase,
  projectId: string
): Promise<ProjectRecord> {
  const project = await database
    .selectFrom('project')
    .select(['id', 'workspaceId', 'teamId', 'name', 'description', 'createdAt', 'updatedAt'])
    .where('id', '=', projectId)
    .executeTakeFirst()
  if (!project) throw new TeamNotFoundError()
  return project
}

/** Whether the person may change a project: an admin of it, of its team, or of the workspace. */
export function managesProject(access: WorkspaceAccess, project: ProjectRecord): boolean {
  if (managesTeam(access, project.teamId)) return true
  const own = access.projects.get(project.id)?.role ?? null
  return capRole(own, access.workspaceRole) === 'admin'
}

/** A project the person sees, or may change with `manage`; one they may not see is not found. */
export async function requireProject(
  database: AccessDatabase,
  userId: string,
  projectId: string,
  need: 'see' | 'manage'
): Promise<{ project: ProjectRecord; access: WorkspaceAccess }> {
  const project = await findProject(database, projectId)
  const access = await requireWorkspace(database, userId, project.workspaceId)
  const manages = managesProject(access, project)
  if (!manages && projectContentRole(access, project.id) === null) throw new TeamNotFoundError()
  if (need === 'manage' && !manages) throw new TeamForbiddenError()
  return { project, access }
}

/** Someone a role is given to must belong to the workspace; anyone else is not found. */
export async function requireWorkspaceMember(
  database: AccessDatabase,
  workspaceId: string,
  userId: string
): Promise<void> {
  const member = await database
    .selectFrom('workspaceMember')
    .select('userId')
    .where('workspaceId', '=', workspaceId)
    .where('userId', '=', userId)
    .executeTakeFirst()
  if (!member) throw new TeamNotFoundError()
}

/** A group of the workspace, by ID; one of another workspace is not found. */
export async function requireGroupIn(
  database: AccessDatabase,
  workspaceId: string,
  groupId: string
): Promise<{ id: string; name: string }> {
  const group = await database
    .selectFrom('userGroup')
    .select(['id', 'name'])
    .where('id', '=', groupId)
    .where('workspaceId', '=', workspaceId)
    .executeTakeFirst()
  if (!group) throw new TeamNotFoundError()
  return group
}

/** The accounts of some people, by their IDs as other tables keep them. */
export async function peopleOf(
  database: AccessDatabase,
  userIds: readonly string[]
): Promise<Map<string, AccessPerson>> {
  const ids = uniq(userIds)
  if (ids.length === 0) return new Map()
  const rows = await database
    .selectFrom('user')
    .select((expression) => [
      userIdText(expression).as('userId'),
      'user.name',
      'user.email',
      'user.image'
    ])
    .where(userIdText, 'in', ids)
    .execute()
  return new Map(
    rows.map((row) => [
      row.userId,
      { userId: row.userId, name: row.name, email: row.email, image: row.image ?? null }
    ])
  )
}

/** How many people each group has, by group. */
export async function groupSizes(
  database: AccessDatabase,
  groupIds: readonly string[]
): Promise<Map<string, number>> {
  if (groupIds.length === 0) return new Map()
  const rows = await database
    .selectFrom('userGroupMember')
    .select((expression) => ['groupId', expression.fn.countAll<string>().as('count')])
    .where('groupId', 'in', uniq(groupIds))
    .groupBy('groupId')
    .execute()
  return new Map(rows.map((row) => [row.groupId, Number(row.count)]))
}

/**
 * Ends the collaboration tickets issued so far for the files a change may take someone's access
 * to, as revoking a grant does: those of a team, of a project, or reached through a group.
 */
export async function advanceCollaborationEpochs(
  database: AccessDatabase,
  scope: { teamId: string } | { projectId: string } | { groupId: string }
): Promise<void> {
  let update = database
    .updateTable('document')
    .set({ collaborationEpoch: (expression) => expression('collaborationEpoch', '+', 1) })
  if ('teamId' in scope) {
    update = update.where(
      'projectId',
      'in',
      database.selectFrom('project').select('id').where('teamId', '=', scope.teamId)
    )
  } else if ('projectId' in scope) {
    update = update.where('projectId', '=', scope.projectId)
  } else {
    const { groupId } = scope
    update = update.where((expression) =>
      expression.or([
        expression(
          'id',
          'in',
          expression
            .selectFrom('documentGroupGrant')
            .select('documentGroupGrant.documentId')
            .where('documentGroupGrant.groupId', '=', groupId)
        ),
        expression(
          'projectId',
          'in',
          expression
            .selectFrom('projectGroup')
            .select('projectGroup.projectId')
            .where('projectGroup.groupId', '=', groupId)
        ),
        expression(
          'projectId',
          'in',
          expression
            .selectFrom('project')
            .innerJoin('teamGroup', 'teamGroup.teamId', 'project.teamId')
            .select('project.id')
            .where('teamGroup.groupId', '=', groupId)
        )
      ])
    )
  }
  await update.execute()
}

/** Whether a role takes away what another gave, so live rooms must hear of it. */
export function narrows(before: string | null | undefined, after: string | null): boolean {
  const rank: Record<string, number> = { viewer: 1, view: 1, editor: 2, edit: 2, admin: 3 }
  return (before ? (rank[before] ?? 0) : 0) > (after ? (rank[after] ?? 0) : 0)
}
