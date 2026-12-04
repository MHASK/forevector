import type {
  AccessRole,
  DocumentPermission,
  TeamVisibility,
  WorkspaceAuditAction,
  WorkspaceAuditTargetKind,
  WorkspaceRole
} from '#cloud/contract'
import type { ColumnType, Generated } from 'kysely'

type TimestampColumn = ColumnType<Date, Date | string | undefined, Date | string | null>

/** Forevector: a team in a workspace; see migration 026. */
export interface TeamTable {
  id: string
  workspaceId: string
  name: string
  description: string | null
  visibility: Generated<TeamVisibility>
  createdBy: string
  createdAt: TimestampColumn
  updatedAt: TimestampColumn
}

export interface TeamMemberTable {
  teamId: string
  userId: string
  role: AccessRole
  createdAt: TimestampColumn
}

export interface TeamJoinRequestTable {
  teamId: string
  userId: string
  createdAt: TimestampColumn
}

export interface UserGroupTable {
  id: string
  workspaceId: string
  name: string
  description: string | null
  createdBy: string
  createdAt: TimestampColumn
  updatedAt: TimestampColumn
}

export interface UserGroupMemberTable {
  groupId: string
  userId: string
  createdAt: TimestampColumn
}

export interface TeamGroupTable {
  teamId: string
  groupId: string
  role: AccessRole
  createdAt: TimestampColumn
}

/** Forevector: a project in a team, which files are filed under; see migration 026. */
export interface ProjectTable {
  id: string
  workspaceId: string
  teamId: string
  name: string
  description: string | null
  createdBy: string
  createdAt: TimestampColumn
  updatedAt: TimestampColumn
}

export interface ProjectMemberTable {
  projectId: string
  userId: string
  role: AccessRole
  createdAt: TimestampColumn
}

export interface ProjectGroupTable {
  projectId: string
  groupId: string
  role: AccessRole
  createdAt: TimestampColumn
}

export interface DocumentGroupGrantTable {
  documentId: string
  groupId: string
  permission: DocumentPermission
  createdBy: string
  createdAt: TimestampColumn
}

/** Forevector: an email domain a workspace claims; see migration 027. */
export interface WorkspaceDomainTable {
  domain: string
  workspaceId: string
  createdBy: string
  createdAt: TimestampColumn
}

export interface WorkspaceInviteLinkTable {
  id: string
  workspaceId: string
  teamId: string | null
  role: AccessRole
  tokenHash: string
  createdBy: string
  createdAt: TimestampColumn
  expiresAt: TimestampColumn
  revokedAt: TimestampColumn | null
  useCount: Generated<number>
  lastUsedAt: TimestampColumn | null
}

/** Forevector: one change to a workspace, for its administrators; see migration 028. */
export interface WorkspaceAuditEventTable {
  id: string
  workspaceId: string
  actorId: string
  action: WorkspaceAuditAction
  targetKind: WorkspaceAuditTargetKind
  targetId: string
  targetName: string | null
  /** Written as JSON text, read back parsed. */
  before: ColumnType<Record<string, unknown> | null, string | null, string | null>
  after: ColumnType<Record<string, unknown> | null, string | null, string | null>
  createdAt: TimestampColumn
  /** The order the log was written in, which the database numbers. */
  seq: ColumnType<string, never, never>
}

/** Forevector: a file or project one person starred; see migration 030. */
export interface StarTable {
  id: string
  userId: string
  workspaceId: string
  documentId: string | null
  projectId: string | null
  createdAt: TimestampColumn
}

/** Forevector: the server's text copy of a project's work space; see migration 031. */
export interface ProjectSpaceTable {
  projectId: string
  /** The space's merged Yjs state, as one V2 update. */
  state: Uint8Array
  bytes: number
  /** Starts at 0; a compacted space starts a new epoch. */
  epoch: Generated<number>
  /** Who wrote it last. */
  updatedBy: string | null
  updatedAt: TimestampColumn
}

/** Forevector's tables, which `CloudDatabase` takes in beside Cloud's own. */
export interface TeamTables {
  team: TeamTable
  teamMember: TeamMemberTable
  teamJoinRequest: TeamJoinRequestTable
  userGroup: UserGroupTable
  userGroupMember: UserGroupMemberTable
  teamGroup: TeamGroupTable
  project: ProjectTable
  projectMember: ProjectMemberTable
  projectGroup: ProjectGroupTable
  documentGroupGrant: DocumentGroupGrantTable
  workspaceDomain: WorkspaceDomainTable
  workspaceInviteLink: WorkspaceInviteLinkTable
  workspaceAuditEvent: WorkspaceAuditEventTable
  star: StarTable
  projectSpace: ProjectSpaceTable
}

/**
 * Forevector: the columns teams add to Cloud's own tables, merged into their interfaces here so
 * `tables.ts` stays as upstream has it.
 */
declare module './tables' {
  interface WorkspaceTable {
    /** The role someone joining through an email domain gets; see migration 027. */
    domainJoinRole: Generated<WorkspaceRole>
  }
  interface DocumentTable {
    /** The project it is filed under, null for a draft; see migration 026. */
    projectId: Generated<string | null>
    /** Whether its library reaches the whole workspace; see migration 026. */
    libraryWorkspaceWide: Generated<boolean>
  }
}
