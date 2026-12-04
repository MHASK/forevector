import type {
  AccessRole,
  DocumentAccessSource,
  DocumentPermission,
  TeamVisibility,
  WorkspaceRole
} from '#cloud/contract'
import {
  accessControl,
  documentRoleCan,
  GRANT_DOCUMENT_ROLE,
  workspaceRoleCan,
  type AccessRequest
} from '#cloud/server/auth/access-control'
import type { CloudDatabase } from '#cloud/server/db'
import type { Kysely, Transaction } from 'kysely'

/**
 * Forevector: who may do what with a file, from every level that can grant it. The order is
 * workspace role, then team role, then project role, then the file's own grants, each inherited
 * downwards, and the most permissive grant that applies wins, with three rules over all of them:
 *
 * - a workspace's administrators and its owner have full control of everything in it;
 * - a workspace viewer never edits, whatever a team, project, or file grant says;
 * - a secret team's files are out of reach of anyone without a role in its tree (the team, one of
 *   its projects, or the file itself, directly or through a group). A share link is a capability
 *   of its own and never comes through here, so a link that grants a file still opens it.
 *
 * A draft, a file in no project, is reached through the workspace role, as every file was before
 * teams. Membership of an open team's workspace lets one view its files; a closed team's files
 * only its members reach. Team, project, and group roles count only while their holder belongs to
 * the workspace. `documentGrantsFrom` is the whole rule and reads no database; the loaders below
 * gather what it reads, for one document or for a whole workspace's listing.
 */

export type AccessDatabase = Kysely<CloudDatabase> | Transaction<CloudDatabase>

const RANK: Record<AccessRole, number> = { viewer: 1, editor: 2, admin: 3 }

/** The most permissive of some roles, or null when there are none. */
export function strongestRole(roles: Iterable<AccessRole | null | undefined>): AccessRole | null {
  let strongest: AccessRole | null = null
  for (const role of roles) {
    if (role && (!strongest || RANK[role] > RANK[strongest])) strongest = role
  }
  return strongest
}

/** The most permissive of some file permissions, or null when there are none. */
export function strongestPermission(
  permissions: Iterable<DocumentPermission | null | undefined>
): DocumentPermission | null {
  let strongest: DocumentPermission | null = null
  for (const permission of permissions) {
    if (permission === 'edit') return 'edit'
    // Forevector: commenting is between viewing and editing.
    if (permission === 'comment') strongest = 'comment'
    if (permission === 'view' && !strongest) strongest = 'view'
  }
  return strongest
}

/**
 * What a team or project role lets its holder do with the files there: an admin as a workspace
 * administrator would, an editor as a workspace editor, a viewer read and comment.
 */
export const contentRoles = {
  admin: accessControl.newRole({
    document: ['create', 'read', 'comment', 'edit', 'moderate', 'share', 'delete', 'purge']
  }),
  editor: accessControl.newRole({
    document: ['create', 'read', 'comment', 'edit', 'moderate', 'share', 'delete']
  }),
  viewer: accessControl.newRole({ document: ['read', 'comment'] })
} satisfies Record<AccessRole, unknown>

export function contentRoleCan(role: AccessRole, request: AccessRequest): boolean {
  return contentRoles[role].authorize(request).success
}

/** A workspace viewer's role anywhere: never more than viewing, whatever else they hold. */
export function capRole(
  role: AccessRole | null,
  workspaceRole: WorkspaceRole | null
): AccessRole | null {
  return role && workspaceRole === 'viewer' ? 'viewer' : role
}

/** Where a file is filed, and the roles the person holds over that place. */
export type DocumentPlacement = {
  visibility: TeamVisibility
  /** Their role in the file's team, directly or through a group. */
  teamRole: AccessRole | null
  /** Their role over the file's project, directly or through a group. */
  projectRole: AccessRole | null
}

/** Everything that decides one person's access to one file. */
export type DocumentAccessFacts = {
  workspaceRole: WorkspaceRole | null
  workspaceOwner: boolean
  /** They made the file. */
  maker: boolean
  /** The file's project and team; null for a draft. */
  placement: DocumentPlacement | null
  /** A grant made to them alone. */
  grant: DocumentPermission | null
  /** The strongest grant made to a group of the workspace they belong to. */
  groupGrant: DocumentPermission | null
}

export type DocumentAccessGrant = {
  source: DocumentAccessSource
  can: (request: AccessRequest) => boolean
}

/** Whether the person reaches the file through the workspace's tree at all. */
function reachable(facts: DocumentAccessFacts): boolean {
  const { placement } = facts
  if (!placement) return true
  return (
    placement.visibility === 'open' ||
    placement.teamRole !== null ||
    placement.projectRole !== null ||
    facts.grant !== null ||
    facts.groupGrant !== null
  )
}

/** The role the workspace's tree gives a member who does not administer it. */
export function inheritedRole(
  workspaceRole: WorkspaceRole,
  placement: DocumentPlacement | null
): AccessRole | null {
  if (!placement) return workspaceRole
  return strongestRole([
    placement.visibility === 'open' ? 'viewer' : null,
    placement.teamRole,
    placement.projectRole
  ])
}

/**
 * Every grant that gives the person access to the file, each checked against its role table, in
 * the order the sources are reported: being its maker, the workspace's tree, and its own grants.
 */
export function documentGrantsFrom(facts: DocumentAccessFacts): DocumentAccessGrant[] {
  const { workspaceRole } = facts
  const grants: DocumentAccessGrant[] = []
  const administers = workspaceRole === 'admin' || (workspaceRole !== null && facts.workspaceOwner)
  // Making a file gives access only while its maker is in the workspace and can reach the file.
  if (workspaceRole !== null && facts.maker && (administers || reachable(facts))) {
    grants.push({ source: 'owner', can: (request) => documentRoleCan('owner', request) })
  }
  if (administers) {
    grants.push({ source: 'workspace', can: (request) => workspaceRoleCan('admin', request) })
  } else if (workspaceRole !== null) {
    const role = inheritedRole(workspaceRole, facts.placement)
    if (role) grants.push({ source: 'workspace', can: (request) => contentRoleCan(role, request) })
  }
  // Groups belong to the workspace, so only its members hold what is granted to them.
  const permission = strongestPermission([
    facts.grant,
    workspaceRole === null ? null : facts.groupGrant
  ])
  if (permission) {
    const role = GRANT_DOCUMENT_ROLE[permission]
    grants.push({ source: 'direct-grant', can: (request) => documentRoleCan(role, request) })
  }
  if (workspaceRole !== 'viewer') return grants
  return grants.map((grant) => ({
    source: grant.source,
    can: (request: AccessRequest) => grant.can(request) && workspaceRoleCan('viewer', request)
  }))
}

/** The groups of the workspace the person belongs to, as a subquery. */
function groupsOf(database: AccessDatabase, userId: string, workspaceId: string) {
  return database
    .selectFrom('userGroupMember')
    .innerJoin('userGroup', 'userGroup.id', 'userGroupMember.groupId')
    .select('userGroupMember.groupId')
    .where('userGroupMember.userId', '=', userId)
    .where('userGroup.workspaceId', '=', workspaceId)
}

/** The person's role in a team, directly or through a group. */
export async function teamRoleOf(
  database: AccessDatabase,
  userId: string,
  workspaceId: string,
  teamId: string
): Promise<AccessRole | null> {
  const rows = await database
    .selectFrom('teamMember')
    .select('role')
    .where('teamId', '=', teamId)
    .where('userId', '=', userId)
    .unionAll(
      database
        .selectFrom('teamGroup')
        .select('role')
        .where('teamId', '=', teamId)
        .where('groupId', 'in', groupsOf(database, userId, workspaceId))
    )
    .execute()
  return strongestRole(rows.map((row) => row.role))
}

/** The person's role over a project, directly or through a group, apart from the team's. */
export async function projectRoleOf(
  database: AccessDatabase,
  userId: string,
  workspaceId: string,
  projectId: string
): Promise<AccessRole | null> {
  const rows = await database
    .selectFrom('projectMember')
    .select('role')
    .where('projectId', '=', projectId)
    .where('userId', '=', userId)
    .unionAll(
      database
        .selectFrom('projectGroup')
        .select('role')
        .where('projectId', '=', projectId)
        .where('groupId', 'in', groupsOf(database, userId, workspaceId))
    )
    .execute()
  return strongestRole(rows.map((row) => row.role))
}

async function groupGrantOf(
  database: AccessDatabase,
  userId: string,
  workspaceId: string,
  documentId: string
): Promise<DocumentPermission | null> {
  const rows = await database
    .selectFrom('documentGroupGrant')
    .select('permission')
    .where('documentId', '=', documentId)
    .where('groupId', 'in', groupsOf(database, userId, workspaceId))
    .execute()
  return strongestPermission(rows.map((row) => row.permission))
}

/**
 * What decides the person's access to a live file, or one in Trash; undefined when there is no
 * such file, or an administrator of the deployment took it down, which puts it out of everyone's
 * reach, its maker's included.
 */
export async function documentAccessFacts(
  database: AccessDatabase,
  userId: string,
  documentId: string,
  place: 'live' | 'trash' = 'live'
): Promise<DocumentAccessFacts | undefined> {
  const document = await database
    .selectFrom('document')
    .innerJoin('workspace', 'workspace.id', 'document.workspaceId')
    .leftJoin('workspaceMember', (join) =>
      join
        .onRef('workspaceMember.workspaceId', '=', 'document.workspaceId')
        .on('workspaceMember.userId', '=', userId)
    )
    .leftJoin('project', 'project.id', 'document.projectId')
    .leftJoin('team', 'team.id', 'project.teamId')
    .leftJoin('documentGrant', (join) =>
      join
        .onRef('documentGrant.documentId', '=', 'document.id')
        .on('documentGrant.userId', '=', userId)
        .on('documentGrant.revokedAt', 'is', null)
    )
    .select([
      'document.createdBy',
      'document.workspaceId',
      'document.projectId',
      'workspace.ownerId',
      'workspaceMember.role as workspaceRole',
      'project.teamId',
      'team.visibility',
      'documentGrant.permission as grantPermission'
    ])
    .where('document.id', '=', documentId)
    .where('document.deletedAt', place === 'live' ? 'is' : 'is not', null)
    .where('document.disabledAt', 'is', null)
    .executeTakeFirst()
  if (!document) return undefined
  const { workspaceRole, workspaceId, projectId, teamId, visibility } = document
  const member = workspaceRole !== null
  const placement: DocumentPlacement | null =
    projectId && teamId && visibility
      ? {
          visibility,
          teamRole: member ? await teamRoleOf(database, userId, workspaceId, teamId) : null,
          projectRole: member ? await projectRoleOf(database, userId, workspaceId, projectId) : null
        }
      : null
  return {
    workspaceRole,
    workspaceOwner: document.ownerId === userId,
    maker: document.createdBy === userId,
    placement,
    grant: document.grantPermission,
    groupGrant: member ? await groupGrantOf(database, userId, workspaceId, documentId) : null
  }
}

/**
 * Everything that decides the person's access across one workspace, read once for a listing: their
 * workspace role, their roles in its teams and projects, and the files granted to them or their
 * groups. Each document's facts then come from `factsFor` without another query.
 */
export type WorkspaceAccess = {
  userId: string
  workspaceId: string
  workspaceRole: WorkspaceRole
  workspaceOwner: boolean
  teams: ReadonlyMap<string, { visibility: TeamVisibility; role: AccessRole | null }>
  projects: ReadonlyMap<string, { teamId: string; role: AccessRole | null }>
  grants: ReadonlyMap<string, DocumentPermission>
  groupGrants: ReadonlyMap<string, DocumentPermission>
}

function strongestBy<T>(
  rows: readonly T[],
  key: (row: T) => string,
  role: (row: T) => AccessRole
): Map<string, AccessRole> {
  const roles = new Map<string, AccessRole>()
  for (const row of rows) {
    const strongest = strongestRole([roles.get(key(row)), role(row)])
    if (strongest) roles.set(key(row), strongest)
  }
  return roles
}

function permissionsBy<T>(
  rows: readonly T[],
  key: (row: T) => string,
  permission: (row: T) => DocumentPermission
): Map<string, DocumentPermission> {
  const permissions = new Map<string, DocumentPermission>()
  for (const row of rows) {
    const strongest = strongestPermission([permissions.get(key(row)), permission(row)])
    if (strongest) permissions.set(key(row), strongest)
  }
  return permissions
}

async function teamRoles(database: AccessDatabase, userId: string, workspaceId: string) {
  const rows = await database
    .selectFrom('teamMember')
    .innerJoin('team', 'team.id', 'teamMember.teamId')
    .select(['teamMember.teamId', 'teamMember.role'])
    .where('team.workspaceId', '=', workspaceId)
    .where('teamMember.userId', '=', userId)
    .unionAll(
      database
        .selectFrom('teamGroup')
        .select(['teamGroup.teamId', 'teamGroup.role'])
        .where('teamGroup.groupId', 'in', groupsOf(database, userId, workspaceId))
    )
    .execute()
  return strongestBy(
    rows,
    (row) => row.teamId,
    (row) => row.role
  )
}

async function projectRoles(database: AccessDatabase, userId: string, workspaceId: string) {
  const rows = await database
    .selectFrom('projectMember')
    .innerJoin('project', 'project.id', 'projectMember.projectId')
    .select(['projectMember.projectId', 'projectMember.role'])
    .where('project.workspaceId', '=', workspaceId)
    .where('projectMember.userId', '=', userId)
    .unionAll(
      database
        .selectFrom('projectGroup')
        .select(['projectGroup.projectId', 'projectGroup.role'])
        .where('projectGroup.groupId', 'in', groupsOf(database, userId, workspaceId))
    )
    .execute()
  return strongestBy(
    rows,
    (row) => row.projectId,
    (row) => row.role
  )
}

/** The person's access across a workspace, or undefined when they are not a member of it. */
export async function loadWorkspaceAccess(
  database: AccessDatabase,
  userId: string,
  workspaceId: string
): Promise<WorkspaceAccess | undefined> {
  const membership = await database
    .selectFrom('workspaceMember')
    .innerJoin('workspace', 'workspace.id', 'workspaceMember.workspaceId')
    .select(['workspaceMember.role', 'workspace.ownerId'])
    .where('workspaceMember.workspaceId', '=', workspaceId)
    .where('workspaceMember.userId', '=', userId)
    .executeTakeFirst()
  if (!membership) return undefined
  const teamRows = await database
    .selectFrom('team')
    .select(['id', 'visibility'])
    .where('workspaceId', '=', workspaceId)
    .execute()
  const projectRows = await database
    .selectFrom('project')
    .select(['id', 'teamId'])
    .where('workspaceId', '=', workspaceId)
    .execute()
  const inTeams = await teamRoles(database, userId, workspaceId)
  const inProjects = await projectRoles(database, userId, workspaceId)
  const grantRows = await database
    .selectFrom('documentGrant')
    .innerJoin('document', 'document.id', 'documentGrant.documentId')
    .select(['documentGrant.documentId', 'documentGrant.permission'])
    .where('document.workspaceId', '=', workspaceId)
    .where('documentGrant.userId', '=', userId)
    .where('documentGrant.revokedAt', 'is', null)
    .execute()
  const groupGrantRows = await database
    .selectFrom('documentGroupGrant')
    .innerJoin('document', 'document.id', 'documentGroupGrant.documentId')
    .select(['documentGroupGrant.documentId', 'documentGroupGrant.permission'])
    .where('document.workspaceId', '=', workspaceId)
    .where('documentGroupGrant.groupId', 'in', groupsOf(database, userId, workspaceId))
    .execute()
  const byDocument = (row: { documentId: string }) => row.documentId
  const permissionOf = (row: { permission: DocumentPermission }) => row.permission
  return {
    userId,
    workspaceId,
    workspaceRole: membership.role,
    workspaceOwner: membership.ownerId === userId,
    teams: new Map(
      teamRows.map((team) => [
        team.id,
        { visibility: team.visibility, role: inTeams.get(team.id) ?? null }
      ])
    ),
    projects: new Map(
      projectRows.map((project) => [
        project.id,
        { teamId: project.teamId, role: inProjects.get(project.id) ?? null }
      ])
    ),
    grants: permissionsBy(grantRows, byDocument, permissionOf),
    groupGrants: permissionsBy(groupGrantRows, byDocument, permissionOf)
  }
}

/** Whether the person administers the workspace: an administrator, or its owner. */
export function administers(access: Pick<WorkspaceAccess, 'workspaceRole' | 'workspaceOwner'>) {
  return access.workspaceRole === 'admin' || access.workspaceOwner
}

/** Where a project is, and the person's roles there; null for a draft or a project gone. */
export function placementOf(
  access: WorkspaceAccess,
  projectId: string | null
): DocumentPlacement | null {
  const project = projectId ? access.projects.get(projectId) : undefined
  const team = project ? access.teams.get(project.teamId) : undefined
  if (!project || !team) return null
  return { visibility: team.visibility, teamRole: team.role, projectRole: project.role }
}

/** One document's facts, from what `loadWorkspaceAccess` read. */
export function factsFor(
  access: WorkspaceAccess,
  document: { id: string; createdBy: string; projectId: string | null }
): DocumentAccessFacts {
  return {
    workspaceRole: access.workspaceRole,
    workspaceOwner: access.workspaceOwner,
    maker: document.createdBy === access.userId,
    placement: placementOf(access, document.projectId),
    grant: access.grants.get(document.id) ?? null,
    groupGrant: access.groupGrants.get(document.id) ?? null
  }
}

export function grantsAllow(grants: readonly DocumentAccessGrant[], request: AccessRequest) {
  return grants.some((grant) => grant.can(request))
}

/**
 * The person's role over a project's files, from the workspace, its team, and the project: what
 * creating, editing, and listing there go by. Administrators of the workspace hold `admin`.
 */
export function projectContentRole(access: WorkspaceAccess, projectId: string): AccessRole | null {
  if (administers(access)) return 'admin'
  return capRole(
    inheritedRole(access.workspaceRole, placementOf(access, projectId)),
    access.workspaceRole
  )
}

/** The person's role in a team as they may use it: none past viewing for a workspace viewer. */
export function teamRoleIn(access: WorkspaceAccess, teamId: string): AccessRole | null {
  if (administers(access)) return 'admin'
  return capRole(access.teams.get(teamId)?.role ?? null, access.workspaceRole)
}

/** Whether the person may add files where `projectId` says: a project, or the drafts with null. */
export function canCreateIn(access: WorkspaceAccess, projectId: string | null): boolean {
  if (!projectId) return workspaceRoleCan(access.workspaceRole, { document: ['create'] })
  const role = projectContentRole(access, projectId)
  return role !== null && contentRoleCan(role, { document: ['create'] })
}

/**
 * Whether the person sees a library published from a file filed under `projectId`: a draft's,
 * or one shared with the whole workspace, every member sees; a team's, its members, those given a
 * role over its project, and the workspace's administrators.
 */
export function seesLibrary(
  access: WorkspaceAccess,
  document: { projectId: string | null; libraryWorkspaceWide: boolean }
): boolean {
  if (!document.projectId || document.libraryWorkspaceWide || administers(access)) return true
  const placement = placementOf(access, document.projectId)
  // A project the workspace no longer knows leaves the library as it was: the workspace's.
  if (placement === null) return true
  return placement.teamRole !== null || placement.projectRole !== null
}
