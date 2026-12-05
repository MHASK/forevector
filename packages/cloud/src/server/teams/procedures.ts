import { teamsContract, type CloudAPIErrorCode } from '#cloud/contract'
import { DocumentForbiddenError, DocumentNotFoundError } from '#cloud/server/documents/errors'
import type { SignedInProcedureContext } from '#cloud/server/tokens'
import { ORPCError } from '@orpc/client'
import { implement } from '@orpc/server'

import { readWorkspaceAudit } from './audit'
import {
  TeamForbiddenError,
  TeamNotEmptyError,
  TeamNotFoundError,
  WorkspaceDomainTakenError
} from './errors'
import { requireAdministers, requireWorkspace } from './scope'
import type { TeamServices } from './service'

/** The code a team domain error answers with, or null for any other error. */
function teamErrorCode(error: unknown): CloudAPIErrorCode | null {
  if (error instanceof TeamNotFoundError || error instanceof DocumentNotFoundError) {
    return 'not_found'
  }
  if (error instanceof TeamForbiddenError || error instanceof DocumentForbiddenError) {
    return 'forbidden'
  }
  if (error instanceof TeamNotEmptyError) {
    return error.reason === 'documents' ? 'not_empty' : 'cleanup_pending'
  }
  if (error instanceof WorkspaceDomainTakenError) return 'domain_taken'
  return null
}

async function teamErrors<T>(options: { next: () => Promise<T> }): Promise<T> {
  try {
    return await options.next()
  } catch (error) {
    const code = teamErrorCode(error)
    if (code) throw new ORPCError(code, { cause: error })
    throw error
  }
}

/**
 * Teams, projects, groups, file placement, sign-in by domain, invite links, and the
 * audit log, as the contract describes them, for the signed-in person. No access token reaches
 * them: they are not among the routes `#cloud/server/api/tokens` lets one through.
 */
export function createTeamProcedures(services: TeamServices) {
  const { teams, projects, groups, documents, signIn, inviteLinks, stars, database } = services
  const routes = implement(teamsContract).$context<SignedInProcedureContext>().use(teamErrors)
  return routes.router({
    browse: routes.browse.handler(({ context, input }) =>
      teams.browse(context.actor.userId, input.params.workspaceId)
    ),
    createTeam: routes.createTeam.handler(async ({ context, input }) => ({
      team: await teams.create(context.actor.userId, input.params.workspaceId, input.body)
    })),
    updateTeam: routes.updateTeam.handler(async ({ context, input }) => ({
      team: await teams.update(context.actor.userId, input.params.teamId, input.body)
    })),
    deleteTeam: routes.deleteTeam.handler(async ({ context, input }) => {
      await teams.remove(context.actor.userId, input.params.teamId)
    }),
    teamMembers: routes.teamMembers.handler(({ context, input }) =>
      teams.members(context.actor.userId, input.params.teamId)
    ),
    putTeamMember: routes.putTeamMember.handler(async ({ context, input }) => {
      const { teamId, userId } = input.params
      await teams.putMember(context.actor.userId, teamId, userId, input.body.role)
    }),
    removeTeamMember: routes.removeTeamMember.handler(async ({ context, input }) => {
      await teams.removeMember(context.actor.userId, input.params.teamId, input.params.userId)
    }),
    putTeamGroup: routes.putTeamGroup.handler(async ({ context, input }) => {
      const { teamId, groupId } = input.params
      await teams.putGroup(context.actor.userId, teamId, groupId, input.body.role)
    }),
    removeTeamGroup: routes.removeTeamGroup.handler(async ({ context, input }) => {
      await teams.removeGroup(context.actor.userId, input.params.teamId, input.params.groupId)
    }),
    joinTeam: routes.joinTeam.handler(async ({ context, input }) => ({
      team: await teams.join(context.actor.userId, input.params.teamId)
    })),
    starred: routes.starred.handler(async ({ context, input }) => ({
      items: await stars.list(context.actor.userId, input.params.workspaceId)
    })),
    starDocument: routes.starDocument.handler(async ({ context, input }) => {
      await stars.star(context.actor.userId, { type: 'document', id: input.params.documentId })
    }),
    unstarDocument: routes.unstarDocument.handler(async ({ context, input }) => {
      await stars.unstar(context.actor.userId, { type: 'document', id: input.params.documentId })
    }),
    starProject: routes.starProject.handler(async ({ context, input }) => {
      await stars.star(context.actor.userId, { type: 'project', id: input.params.projectId })
    }),
    unstarProject: routes.unstarProject.handler(async ({ context, input }) => {
      await stars.unstar(context.actor.userId, { type: 'project', id: input.params.projectId })
    }),
    declineJoinRequest: routes.declineJoinRequest.handler(async ({ context, input }) => {
      await teams.declineRequest(context.actor.userId, input.params.teamId, input.params.userId)
    }),

    createProject: routes.createProject.handler(async ({ context, input }) => ({
      project: await projects.create(context.actor.userId, input.params.teamId, input.body)
    })),
    updateProject: routes.updateProject.handler(async ({ context, input }) => ({
      project: await projects.update(context.actor.userId, input.params.projectId, input.body)
    })),
    deleteProject: routes.deleteProject.handler(async ({ context, input }) => {
      await projects.remove(context.actor.userId, input.params.projectId)
    }),
    projectMembers: routes.projectMembers.handler(({ context, input }) =>
      projects.members(context.actor.userId, input.params.projectId)
    ),
    putProjectMember: routes.putProjectMember.handler(async ({ context, input }) => {
      const { projectId, userId } = input.params
      await projects.putMember(context.actor.userId, projectId, userId, input.body.role)
    }),
    removeProjectMember: routes.removeProjectMember.handler(async ({ context, input }) => {
      const { projectId, userId } = input.params
      await projects.removeMember(context.actor.userId, projectId, userId)
    }),
    putProjectGroup: routes.putProjectGroup.handler(async ({ context, input }) => {
      const { projectId, groupId } = input.params
      await projects.putGroup(context.actor.userId, projectId, groupId, input.body.role)
    }),
    removeProjectGroup: routes.removeProjectGroup.handler(async ({ context, input }) => {
      const { projectId, groupId } = input.params
      await projects.removeGroup(context.actor.userId, projectId, groupId)
    }),

    moveDocument: routes.moveDocument.handler(async ({ context, input }) => {
      await documents.move(context.actor.userId, input.params.documentId, input.body.projectId)
    }),
    documentGroups: routes.documentGroups.handler(async ({ context, input }) => ({
      groups: await documents.groups(context.actor.userId, input.params.documentId)
    })),
    putDocumentGroup: routes.putDocumentGroup.handler(async ({ context, input }) => {
      const { documentId, groupId } = input.params
      await documents.putGroup(context.actor.userId, documentId, groupId, input.body.permission)
    }),
    removeDocumentGroup: routes.removeDocumentGroup.handler(async ({ context, input }) => {
      const { documentId, groupId } = input.params
      await documents.removeGroup(context.actor.userId, documentId, groupId)
    }),
    libraryVisibility: routes.libraryVisibility.handler(async ({ context, input }) => {
      await documents.setLibraryVisibility(
        context.actor.userId,
        input.params.documentId,
        input.body.workspaceWide
      )
    }),

    groups: routes.groups.handler(({ context, input }) =>
      groups.list(context.actor.userId, input.params.workspaceId)
    ),
    createGroup: routes.createGroup.handler(async ({ context, input }) => ({
      group: await groups.create(context.actor.userId, input.params.workspaceId, input.body)
    })),
    updateGroup: routes.updateGroup.handler(async ({ context, input }) => ({
      group: await groups.update(context.actor.userId, input.params.groupId, input.body)
    })),
    deleteGroup: routes.deleteGroup.handler(async ({ context, input }) => {
      await groups.remove(context.actor.userId, input.params.groupId)
    }),
    addGroupMember: routes.addGroupMember.handler(async ({ context, input }) => {
      await groups.addMember(context.actor.userId, input.params.groupId, input.params.userId)
    }),
    removeGroupMember: routes.removeGroupMember.handler(async ({ context, input }) => {
      await groups.removeMember(context.actor.userId, input.params.groupId, input.params.userId)
    }),

    signIn: routes.signIn.handler(({ context, input }) =>
      signIn.get(context.actor.userId, input.params.workspaceId)
    ),
    updateSignIn: routes.updateSignIn.handler(({ context, input }) =>
      signIn.update(context.actor.userId, input.params.workspaceId, input.body.domainJoinRole)
    ),
    addDomain: routes.addDomain.handler(({ context, input }) =>
      signIn.addDomain(context.actor.userId, input.params.workspaceId, input.body.domain)
    ),
    removeDomain: routes.removeDomain.handler(({ context, input }) =>
      signIn.removeDomain(context.actor.userId, input.params.workspaceId, input.params.domain)
    ),

    inviteLinks: routes.inviteLinks.handler(async ({ context, input }) => ({
      links: await inviteLinks.list(context.actor.userId, input.params.workspaceId)
    })),
    createInviteLink: routes.createInviteLink.handler(({ context, input }) =>
      inviteLinks.create(context.actor.userId, input.params.workspaceId, input.body)
    ),
    revokeInviteLink: routes.revokeInviteLink.handler(async ({ context, input }) => {
      const { workspaceId, linkId } = input.params
      await inviteLinks.revoke(context.actor.userId, workspaceId, linkId)
    }),

    audit: routes.audit.handler(async ({ context, input }) => {
      const { workspaceId } = input.params
      requireAdministers(await requireWorkspace(database, context.actor.userId, workspaceId))
      return readWorkspaceAudit(database, workspaceId, input.query, context.roomProtocol ?? 1)
    })
  })
}
