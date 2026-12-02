import { oc, type ErrorMap } from '@orpc/contract'
import * as v from 'valibot'

import {
  addWorkspaceDomainSchema,
  createdInviteLinkSchema,
  createInviteLinkSchema,
  createProjectSchema,
  createTeamSchema,
  createUserGroupSchema,
  documentGroupGrantSchema,
  inviteLinksSchema,
  libraryVisibilitySchema,
  moveDocumentSchema,
  projectMembersSchema,
  projectSummarySchema,
  putDocumentGroupGrantSchema,
  putRoleSchema,
  starredSchema,
  teamMembersSchema,
  teamSummarySchema,
  updateProjectSchema,
  updateTeamSchema,
  updateUserGroupSchema,
  updateWorkspaceSignInSchema,
  userGroupSchema,
  userGroupsSchema,
  workspaceAuditPageSchema,
  workspaceAuditQuerySchema,
  workspaceBrowserSchema,
  workspaceDomainNameSchema,
  workspaceSignInSchema
} from '../teams'
import { documentParamsSchema, uuidParamSchema, workspaceParamsSchema } from './params'
import { at } from './route'

/** Forevector: what a team, project, group, or workspace access route may answer besides its result. */
export const TEAM_ERRORS = {
  not_found: {},
  forbidden: {},
  not_empty: {},
  cleanup_pending: {},
  already_member: {},
  domain_taken: {}
} satisfies ErrorMap

const route = oc.errors(TEAM_ERRORS)

/** A route parameter the server takes as text, such as a user ID. */
const textParamSchema = v.pipe(v.string(), v.minLength(1))

const teamParamsSchema = v.object({ teamId: uuidParamSchema })
const teamUserParamsSchema = v.object({ teamId: uuidParamSchema, userId: textParamSchema })
const teamGroupParamsSchema = v.object({ teamId: uuidParamSchema, groupId: uuidParamSchema })
const projectParamsSchema = v.object({ projectId: uuidParamSchema })
const projectUserParamsSchema = v.object({ projectId: uuidParamSchema, userId: textParamSchema })
const projectGroupParamsSchema = v.object({
  projectId: uuidParamSchema,
  groupId: uuidParamSchema
})
const groupParamsSchema = v.object({ groupId: uuidParamSchema })
const groupUserParamsSchema = v.object({ groupId: uuidParamSchema, userId: textParamSchema })
const documentGroupParamsSchema = v.object({
  documentId: uuidParamSchema,
  groupId: uuidParamSchema
})
const domainParamsSchema = v.object({
  workspaceId: uuidParamSchema,
  domain: workspaceDomainNameSchema
})
const inviteLinkParamsSchema = v.object({
  workspaceId: uuidParamSchema,
  linkId: uuidParamSchema
})

const teamResultSchema = v.object({ team: teamSummarySchema })
const projectResultSchema = v.object({ project: projectSummarySchema })
const groupResultSchema = v.object({ group: userGroupSchema })

/**
 * Forevector: teams, projects, and groups in a workspace, who may do what in them, the files they
 * hold, and how people join the workspace: by email domain, by invite link, and what its audit log
 * says of every change. Every route takes a signed-in session alone.
 */
export const teamsContract = {
  browse: route
    .meta(at('GET', '/workspaces/{workspaceId}/teams'))
    .input(v.object({ params: workspaceParamsSchema }))
    .output(workspaceBrowserSchema),
  createTeam: route
    .meta(at('POST', '/workspaces/{workspaceId}/teams', { successStatus: 201 }))
    .input(v.object({ params: workspaceParamsSchema, body: createTeamSchema }))
    .output(teamResultSchema),
  updateTeam: route
    .meta(at('PATCH', '/teams/{teamId}'))
    .input(v.object({ params: teamParamsSchema, body: updateTeamSchema }))
    .output(teamResultSchema),
  deleteTeam: route
    .meta(at('DELETE', '/teams/{teamId}', { successStatus: 204 }))
    .input(v.object({ params: teamParamsSchema })),
  teamMembers: route
    .meta(at('GET', '/teams/{teamId}/members'))
    .input(v.object({ params: teamParamsSchema }))
    .output(teamMembersSchema),
  putTeamMember: route
    .meta(at('PUT', '/teams/{teamId}/members/{userId}', { successStatus: 204 }))
    .input(v.object({ params: teamUserParamsSchema, body: putRoleSchema })),
  removeTeamMember: route
    .meta(at('DELETE', '/teams/{teamId}/members/{userId}', { successStatus: 204 }))
    .input(v.object({ params: teamUserParamsSchema })),
  putTeamGroup: route
    .meta(at('PUT', '/teams/{teamId}/groups/{groupId}', { successStatus: 204 }))
    .input(v.object({ params: teamGroupParamsSchema, body: putRoleSchema })),
  removeTeamGroup: route
    .meta(at('DELETE', '/teams/{teamId}/groups/{groupId}', { successStatus: 204 }))
    .input(v.object({ params: teamGroupParamsSchema })),
  /** Joins an open team, or asks to join a closed one. */
  joinTeam: route
    .meta(at('POST', '/teams/{teamId}/join'))
    .input(v.object({ params: teamParamsSchema }))
    .output(teamResultSchema),
  declineJoinRequest: route
    .meta(at('DELETE', '/teams/{teamId}/requests/{userId}', { successStatus: 204 }))
    .input(v.object({ params: teamUserParamsSchema })),

  /** What the person starred in a workspace that they can still open, newest star first. */
  starred: route
    .meta(at('GET', '/workspaces/{workspaceId}/starred'))
    .input(v.object({ params: workspaceParamsSchema }))
    .output(starredSchema),
  /** Stars a file the person can open; starring it again changes nothing. */
  starDocument: route
    .meta(at('PUT', '/documents/{documentId}/star', { successStatus: 204 }))
    .input(v.object({ params: documentParamsSchema })),
  unstarDocument: route
    .meta(at('DELETE', '/documents/{documentId}/star', { successStatus: 204 }))
    .input(v.object({ params: documentParamsSchema })),
  /** Stars a project the person sees; starring it again changes nothing. */
  starProject: route
    .meta(at('PUT', '/projects/{projectId}/star', { successStatus: 204 }))
    .input(v.object({ params: projectParamsSchema })),
  unstarProject: route
    .meta(at('DELETE', '/projects/{projectId}/star', { successStatus: 204 }))
    .input(v.object({ params: projectParamsSchema })),

  createProject: route
    .meta(at('POST', '/teams/{teamId}/projects', { successStatus: 201 }))
    .input(v.object({ params: teamParamsSchema, body: createProjectSchema }))
    .output(projectResultSchema),
  updateProject: route
    .meta(at('PATCH', '/projects/{projectId}'))
    .input(v.object({ params: projectParamsSchema, body: updateProjectSchema }))
    .output(projectResultSchema),
  deleteProject: route
    .meta(at('DELETE', '/projects/{projectId}', { successStatus: 204 }))
    .input(v.object({ params: projectParamsSchema })),
  projectMembers: route
    .meta(at('GET', '/projects/{projectId}/members'))
    .input(v.object({ params: projectParamsSchema }))
    .output(projectMembersSchema),
  putProjectMember: route
    .meta(at('PUT', '/projects/{projectId}/members/{userId}', { successStatus: 204 }))
    .input(v.object({ params: projectUserParamsSchema, body: putRoleSchema })),
  removeProjectMember: route
    .meta(at('DELETE', '/projects/{projectId}/members/{userId}', { successStatus: 204 }))
    .input(v.object({ params: projectUserParamsSchema })),
  putProjectGroup: route
    .meta(at('PUT', '/projects/{projectId}/groups/{groupId}', { successStatus: 204 }))
    .input(v.object({ params: projectGroupParamsSchema, body: putRoleSchema })),
  removeProjectGroup: route
    .meta(at('DELETE', '/projects/{projectId}/groups/{groupId}', { successStatus: 204 }))
    .input(v.object({ params: projectGroupParamsSchema })),

  /** Files a document under a project, or back among the workspace's drafts. */
  moveDocument: route
    .meta(at('PUT', '/documents/{documentId}/project', { successStatus: 204 }))
    .input(v.object({ params: documentParamsSchema, body: moveDocumentSchema })),
  documentGroups: route
    .meta(at('GET', '/documents/{documentId}/groups'))
    .input(v.object({ params: documentParamsSchema }))
    .output(v.object({ groups: v.array(documentGroupGrantSchema) })),
  putDocumentGroup: route
    .meta(at('PUT', '/documents/{documentId}/groups/{groupId}', { successStatus: 204 }))
    .input(v.object({ params: documentGroupParamsSchema, body: putDocumentGroupGrantSchema })),
  removeDocumentGroup: route
    .meta(at('DELETE', '/documents/{documentId}/groups/{groupId}', { successStatus: 204 }))
    .input(v.object({ params: documentGroupParamsSchema })),
  libraryVisibility: route
    .meta(at('PUT', '/documents/{documentId}/library/visibility', { successStatus: 204 }))
    .input(v.object({ params: documentParamsSchema, body: libraryVisibilitySchema })),

  groups: route
    .meta(at('GET', '/workspaces/{workspaceId}/groups'))
    .input(v.object({ params: workspaceParamsSchema }))
    .output(userGroupsSchema),
  createGroup: route
    .meta(at('POST', '/workspaces/{workspaceId}/groups', { successStatus: 201 }))
    .input(v.object({ params: workspaceParamsSchema, body: createUserGroupSchema }))
    .output(groupResultSchema),
  updateGroup: route
    .meta(at('PATCH', '/groups/{groupId}'))
    .input(v.object({ params: groupParamsSchema, body: updateUserGroupSchema }))
    .output(groupResultSchema),
  deleteGroup: route
    .meta(at('DELETE', '/groups/{groupId}', { successStatus: 204 }))
    .input(v.object({ params: groupParamsSchema })),
  addGroupMember: route
    .meta(at('PUT', '/groups/{groupId}/members/{userId}', { successStatus: 204 }))
    .input(v.object({ params: groupUserParamsSchema })),
  removeGroupMember: route
    .meta(at('DELETE', '/groups/{groupId}/members/{userId}', { successStatus: 204 }))
    .input(v.object({ params: groupUserParamsSchema })),

  signIn: route
    .meta(at('GET', '/workspaces/{workspaceId}/sign-in'))
    .input(v.object({ params: workspaceParamsSchema }))
    .output(workspaceSignInSchema),
  updateSignIn: route
    .meta(at('PATCH', '/workspaces/{workspaceId}/sign-in'))
    .input(v.object({ params: workspaceParamsSchema, body: updateWorkspaceSignInSchema }))
    .output(workspaceSignInSchema),
  addDomain: route
    .meta(at('POST', '/workspaces/{workspaceId}/domains'))
    .input(v.object({ params: workspaceParamsSchema, body: addWorkspaceDomainSchema }))
    .output(workspaceSignInSchema),
  removeDomain: route
    .meta(at('DELETE', '/workspaces/{workspaceId}/domains/{domain}'))
    .input(v.object({ params: domainParamsSchema }))
    .output(workspaceSignInSchema),

  inviteLinks: route
    .meta(at('GET', '/workspaces/{workspaceId}/invite-links'))
    .input(v.object({ params: workspaceParamsSchema }))
    .output(inviteLinksSchema),
  createInviteLink: route
    .meta(at('POST', '/workspaces/{workspaceId}/invite-links', { successStatus: 201 }))
    .input(v.object({ params: workspaceParamsSchema, body: createInviteLinkSchema }))
    .output(createdInviteLinkSchema),
  revokeInviteLink: route
    .meta(at('DELETE', '/workspaces/{workspaceId}/invite-links/{linkId}', { successStatus: 204 }))
    .input(v.object({ params: inviteLinkParamsSchema })),

  audit: route
    .meta(at('GET', '/workspaces/{workspaceId}/audit'))
    .input(v.object({ params: workspaceParamsSchema, query: workspaceAuditQuerySchema }))
    .output(workspaceAuditPageSchema)
}
