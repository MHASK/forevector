import * as v from 'valibot'

import { documentKindSchema, documentPermissionSchema } from './documents'
import { workspaceRoleSchema } from './workspaces'

/**
 * A workspace's teams, their projects, groups of people, and who may do what in them.
 * A workspace holds teams, a team holds projects, and a project holds files; a file in no project
 * is one of the workspace's drafts, which every member reaches through their workspace role.
 */

const uuidSchema = v.pipe(v.string(), v.uuid())
const nameSchema = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(100))
const descriptionSchema = v.pipe(v.string(), v.trim(), v.maxLength(500))

/** The longest a team, project, or group description may be. */
export const TEAM_DESCRIPTION_MAX_LENGTH = 500

/**
 * Who sees a team: `open` teams every member of the workspace sees, views the files of, and may
 * join; `closed` teams they see and ask to join; `secret` teams only their members see.
 */
export const teamVisibilitySchema = v.picklist(['open', 'closed', 'secret'])
export type TeamVisibility = v.InferOutput<typeof teamVisibilitySchema>

/** A role in a team or project, given to a person or a group: what it lets them do there. */
export const accessRoleSchema = v.picklist(['viewer', 'editor', 'admin'])
export type AccessRole = v.InferOutput<typeof accessRoleSchema>

export const teamSummarySchema = v.object({
  id: uuidSchema,
  workspaceId: uuidSchema,
  name: v.string(),
  description: v.nullable(v.string()),
  visibility: teamVisibilitySchema,
  /** The person's role in the team, directly or through a group; null when they are not in it. */
  role: v.nullable(accessRoleSchema),
  /** Whether the person may change the team: its admins and the workspace's. */
  canManage: v.boolean(),
  /** Whether the person may add projects to it. */
  canCreateProjects: v.boolean(),
  /** Whether the person may join it now, as anyone may join an open team. */
  canJoin: v.boolean(),
  /** Whether the person asked to join this closed team and waits for an answer. */
  joinRequested: v.boolean(),
  memberCount: v.number(),
  createdAt: v.string(),
  updatedAt: v.string()
})
export type TeamSummary = v.InferOutput<typeof teamSummarySchema>

export const projectSummarySchema = v.object({
  id: uuidSchema,
  workspaceId: uuidSchema,
  teamId: uuidSchema,
  name: v.string(),
  description: v.nullable(v.string()),
  /**
   * The person's strongest role over the project's files, from the workspace, the team, or the
   * project itself; null when they see only files shared with them one by one.
   */
  role: v.nullable(accessRoleSchema),
  /** Whether the person may rename, delete, and give access to the project. */
  canManage: v.boolean(),
  createdAt: v.string(),
  updatedAt: v.string()
})
export type ProjectSummary = v.InferOutput<typeof projectSummarySchema>

/** What the file browser shows of a workspace: the teams and projects the person sees. */
export const workspaceBrowserSchema = v.object({
  teams: v.array(teamSummarySchema),
  projects: v.array(projectSummarySchema),
  /** Whether the person may start teams: anyone who can edit in the workspace. */
  canCreateTeams: v.boolean(),
  /** Whether the person administers the workspace, and so every team in it. */
  canManageWorkspace: v.boolean()
})
export type WorkspaceBrowser = v.InferOutput<typeof workspaceBrowserSchema>

export const createTeamSchema = v.object({
  name: nameSchema,
  description: v.optional(descriptionSchema),
  visibility: v.optional(teamVisibilitySchema, 'open')
})
export type CreateTeamInput = v.InferOutput<typeof createTeamSchema>

export const updateTeamSchema = v.object({
  name: v.optional(nameSchema),
  description: v.optional(v.nullable(descriptionSchema)),
  visibility: v.optional(teamVisibilitySchema)
})
export type UpdateTeamInput = v.InferOutput<typeof updateTeamSchema>

export const createProjectSchema = v.object({
  name: nameSchema,
  description: v.optional(descriptionSchema)
})
export type CreateProjectInput = v.InferOutput<typeof createProjectSchema>

export const updateProjectSchema = v.object({
  name: v.optional(nameSchema),
  description: v.optional(v.nullable(descriptionSchema))
})
export type UpdateProjectInput = v.InferOutput<typeof updateProjectSchema>

/** Someone named in a members list, by their account. */
export const accessPersonSchema = v.object({
  userId: v.string(),
  name: v.string(),
  email: v.string(),
  image: v.nullable(v.string())
})
export type AccessPerson = v.InferOutput<typeof accessPersonSchema>

export const roleMemberSchema = v.object({
  ...accessPersonSchema.entries,
  role: accessRoleSchema,
  addedAt: v.string()
})
export type RoleMember = v.InferOutput<typeof roleMemberSchema>

export const roleGroupSchema = v.object({
  groupId: uuidSchema,
  name: v.string(),
  memberCount: v.number(),
  role: accessRoleSchema,
  addedAt: v.string()
})
export type RoleGroup = v.InferOutput<typeof roleGroupSchema>

export const teamJoinRequestSchema = v.object({
  ...accessPersonSchema.entries,
  requestedAt: v.string()
})

/** Who belongs to a team, directly or through groups, and who asked to join it. */
export const teamMembersSchema = v.object({
  members: v.array(roleMemberSchema),
  groups: v.array(roleGroupSchema),
  /** Only those who manage the team see the people waiting to join it. */
  requests: v.array(teamJoinRequestSchema)
})
export type TeamMembers = v.InferOutput<typeof teamMembersSchema>

/** The people and groups whose role over a project differs from what the team gives them. */
export const projectMembersSchema = v.object({
  members: v.array(roleMemberSchema),
  groups: v.array(roleGroupSchema)
})
export type ProjectMembers = v.InferOutput<typeof projectMembersSchema>

export const putRoleSchema = v.object({ role: accessRoleSchema })
export type PutRoleInput = v.InferOutput<typeof putRoleSchema>

export const userGroupSchema = v.object({
  id: uuidSchema,
  workspaceId: uuidSchema,
  name: v.string(),
  description: v.nullable(v.string()),
  members: v.array(accessPersonSchema),
  createdAt: v.string(),
  updatedAt: v.string()
})
export type UserGroup = v.InferOutput<typeof userGroupSchema>

export const userGroupsSchema = v.object({
  groups: v.array(userGroupSchema),
  /** Whether the person may make, change, and delete groups: the workspace's administrators. */
  canManage: v.boolean()
})
export type UserGroups = v.InferOutput<typeof userGroupsSchema>

export const createUserGroupSchema = v.object({
  name: nameSchema,
  description: v.optional(descriptionSchema)
})
export type CreateUserGroupInput = v.InferOutput<typeof createUserGroupSchema>

export const updateUserGroupSchema = v.object({
  name: v.optional(nameSchema),
  description: v.optional(v.nullable(descriptionSchema))
})
export type UpdateUserGroupInput = v.InferOutput<typeof updateUserGroupSchema>

/** A group given access to one file. */
export const documentGroupGrantSchema = v.object({
  groupId: uuidSchema,
  name: v.string(),
  memberCount: v.number(),
  permission: documentPermissionSchema,
  createdAt: v.string()
})
export type DocumentGroupGrant = v.InferOutput<typeof documentGroupGrantSchema>

export const putDocumentGroupGrantSchema = v.object({ permission: documentPermissionSchema })

/** Where a file goes: a project, or the workspace's drafts with null. */
export const moveDocumentSchema = v.object({ projectId: v.nullable(uuidSchema) })
export type MoveDocumentInput = v.InferOutput<typeof moveDocumentSchema>

/**
 * Who sees a library published from a team's file: the team, or the whole workspace. A draft's
 * library is the workspace's whatever this says, as drafts are.
 */
export const libraryVisibilitySchema = v.object({ workspaceWide: v.boolean() })
export type LibraryVisibility = v.InferOutput<typeof libraryVisibilitySchema>

/** An email domain, such as `example.com`, in lowercase. */
export const workspaceDomainNameSchema = v.pipe(
  v.string(),
  v.trim(),
  v.toLowerCase(),
  v.maxLength(253),
  v.regex(
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/,
    'A domain such as example.com'
  )
)

/**
 * The sign-ins that may join a workspace by their email's domain: those whose provider verifies
 * the address. An organisation's own single sign-on (OIDC, SAML) joins this list when it lands.
 */
export const domainJoinProviderSchema = v.picklist(['google'])
export type DomainJoinProvider = v.InferOutput<typeof domainJoinProviderSchema>

/** How people join a workspace by signing in: its email domains, and the role they join at. */
export const workspaceSignInSchema = v.object({
  domains: v.array(v.object({ domain: v.string(), addedAt: v.string() })),
  /** The role someone who joins through a domain gets. */
  domainJoinRole: workspaceRoleSchema,
  /** The sign-ins this server offers that join by domain; empty when none is configured. */
  providers: v.array(domainJoinProviderSchema)
})
export type WorkspaceSignIn = v.InferOutput<typeof workspaceSignInSchema>

export const updateWorkspaceSignInSchema = v.object({ domainJoinRole: workspaceRoleSchema })
export const addWorkspaceDomainSchema = v.object({ domain: workspaceDomainNameSchema })

/** The longest an invite link may stay open. */
export const INVITE_LINK_MAX_DAYS = 90

/** A link anyone may join a workspace, or one of its teams, with: at a role, until it expires. */
export const inviteLinkSchema = v.object({
  id: uuidSchema,
  workspaceId: uuidSchema,
  /** The team it joins, besides the workspace; null for the workspace alone. */
  teamId: v.nullable(uuidSchema),
  teamName: v.nullable(v.string()),
  role: accessRoleSchema,
  createdBy: v.object({ id: v.string(), name: v.nullable(v.string()) }),
  createdAt: v.string(),
  expiresAt: v.string(),
  useCount: v.number(),
  lastUsedAt: v.nullable(v.string())
})
export type InviteLink = v.InferOutput<typeof inviteLinkSchema>

export const inviteLinksSchema = v.object({ links: v.array(inviteLinkSchema) })

export const createInviteLinkSchema = v.object({
  teamId: v.optional(v.nullable(uuidSchema)),
  role: accessRoleSchema,
  expiresInDays: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(INVITE_LINK_MAX_DAYS))
})
export type CreateInviteLinkInput = v.InferOutput<typeof createInviteLinkSchema>

/** A new link and its address, which carries its secret and is shown this once. */
export const createdInviteLinkSchema = v.object({ link: inviteLinkSchema, url: v.string() })
export type CreatedInviteLink = v.InferOutput<typeof createdInviteLinkSchema>

/** What a workspace's audit log records: one kind of change each. */
export const WORKSPACE_AUDIT_ACTIONS = [
  'member.invited',
  'member.invitation_revoked',
  'member.joined',
  'member.role_changed',
  'member.removed',
  'team.created',
  'team.updated',
  'team.deleted',
  'team.member_set',
  'team.member_removed',
  'team.group_set',
  'team.group_removed',
  'team.join_requested',
  'team.join_declined',
  'project.created',
  'project.updated',
  'project.deleted',
  'project.member_set',
  'project.member_removed',
  'project.group_set',
  'project.group_removed',
  'group.created',
  'group.updated',
  'group.deleted',
  'group.member_added',
  'group.member_removed',
  'document.moved',
  'document.grant_set',
  'document.grant_revoked',
  'document.group_grant_set',
  'document.group_grant_revoked',
  'share_link.created',
  'share_link.updated',
  'share_link.rotated',
  'share_link.revoked',
  'domain.added',
  'domain.removed',
  'sign_in.updated',
  'invite_link.created',
  'invite_link.revoked',
  'invite_link.used',
  'library.visibility_changed',
  // An administrator let the workspace's files move to room protocol 2 (`room-protocol.ts`).
  'room_protocol.readied'
] as const

/**
 * Audit actions editors before room protocol 2 don't know, and refuse a page of the
 * log with: the log leaves them out for an editor that doesn't name protocol 2.
 */
export const ROOM_PROTOCOL_2_AUDIT_ACTIONS: readonly WorkspaceAuditAction[] = [
  'room_protocol.readied'
]
export const workspaceAuditActionSchema = v.picklist(WORKSPACE_AUDIT_ACTIONS)
export type WorkspaceAuditAction = v.InferOutput<typeof workspaceAuditActionSchema>

export const workspaceAuditTargetKindSchema = v.picklist([
  'workspace',
  'member',
  'invitation',
  'team',
  'project',
  'group',
  'document',
  'share_link',
  'domain',
  'invite_link',
  'library'
])
export type WorkspaceAuditTargetKind = v.InferOutput<typeof workspaceAuditTargetKindSchema>

const auditStateSchema = v.nullable(v.record(v.string(), v.unknown()))

/** One change to a workspace: who made it, what it was, to what, before and after, and when. */
export const workspaceAuditEventSchema = v.object({
  id: uuidSchema,
  action: workspaceAuditActionSchema,
  actor: v.object({ id: v.string(), name: v.nullable(v.string()) }),
  target: v.object({
    kind: workspaceAuditTargetKindSchema,
    id: v.string(),
    name: v.nullable(v.string())
  }),
  before: auditStateSchema,
  after: auditStateSchema,
  createdAt: v.string()
})
export type WorkspaceAuditEvent = v.InferOutput<typeof workspaceAuditEventSchema>

/** The most events one page of the audit log holds. */
export const WORKSPACE_AUDIT_PAGE_MAX = 200

export const workspaceAuditQuerySchema = v.object({
  action: v.optional(workspaceAuditActionSchema),
  actorId: v.optional(v.pipe(v.string(), v.minLength(1))),
  targetKind: v.optional(workspaceAuditTargetKindSchema),
  targetId: v.optional(v.pipe(v.string(), v.minLength(1))),
  /** Events from before this time, as the previous page's `nextBefore` says. */
  before: v.optional(v.pipe(v.string(), v.isoTimestamp())),
  limit: v.optional(
    v.pipe(
      v.string(),
      v.toNumber(),
      v.integer(),
      v.minValue(1),
      v.maxValue(WORKSPACE_AUDIT_PAGE_MAX)
    )
  )
})
export type WorkspaceAuditQuery = v.InferOutput<typeof workspaceAuditQuerySchema>

export const workspaceAuditPageSchema = v.object({
  events: v.array(workspaceAuditEventSchema),
  /** Where the next page starts; null on the last. */
  nextBefore: v.nullable(v.string())
})
export type WorkspaceAuditPage = v.InferOutput<typeof workspaceAuditPageSchema>

/** What a person can star: a file, canvases included, or a project. */
export const starTargetTypeSchema = v.picklist(['document', 'project'])
export type StarTargetType = v.InferOutput<typeof starTargetTypeSchema>

/** One starred file or project, by its type and ID. */
export type StarTarget = { type: StarTargetType; id: string }

export const starredItemSchema = v.variant('type', [
  v.object({
    type: v.literal('document'),
    id: uuidSchema,
    workspaceId: uuidSchema,
    name: v.string(),
    /** The file's kind: a design, board, slides, or canvas. */
    kind: documentKindSchema,
    /** The project it is filed under; null for a draft. */
    projectId: v.nullable(uuidSchema),
    updatedAt: v.string(),
    starredAt: v.string()
  }),
  v.object({
    type: v.literal('project'),
    id: uuidSchema,
    workspaceId: uuidSchema,
    teamId: uuidSchema,
    name: v.string(),
    updatedAt: v.string(),
    starredAt: v.string()
  })
])
export type StarredItem = v.InferOutput<typeof starredItemSchema>

/**
 * What the person starred in a workspace, newest star first: only what they can still
 * open, and nothing in Trash.
 */
export const starredSchema = v.object({ items: v.array(starredItemSchema) })
export type Starred = v.InferOutput<typeof starredSchema>
