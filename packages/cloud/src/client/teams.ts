import type {
  AccessRole,
  CreatedInviteLink,
  CreateInviteLinkInput,
  CreateProjectInput,
  CreateTeamInput,
  CreateUserGroupInput,
  DocumentGroupGrant,
  DocumentPermission,
  InviteLink,
  ProjectMembers,
  ProjectSummary,
  StarredItem,
  StarTarget,
  TeamMembers,
  TeamSummary,
  UpdateProjectInput,
  UpdateTeamInput,
  UpdateUserGroupInput,
  UserGroup,
  UserGroups,
  WorkspaceAuditPage,
  WorkspaceAuditQuery,
  WorkspaceBrowser,
  WorkspaceRole,
  WorkspaceSignIn
} from '#cloud/contract'

import type { CloudContractClient } from './contract'

/**
 * Forevector: a workspace's teams, projects, and groups, who may do what in them, where files are
 * filed, how people join by domain or invite link, and the audit log.
 */
export function createTeamRequests(contract: CloudContractClient['teams']) {
  return {
    /** The teams and projects the person sees in a workspace, for the file browser. */
    browseWorkspace(workspaceId: string): Promise<WorkspaceBrowser> {
      return contract.browse({ params: { workspaceId } })
    },
    async createTeam(workspaceId: string, input: CreateTeamInput): Promise<TeamSummary> {
      return (await contract.createTeam({ params: { workspaceId }, body: input })).team
    },
    async updateTeam(teamId: string, input: UpdateTeamInput): Promise<TeamSummary> {
      return (await contract.updateTeam({ params: { teamId }, body: input })).team
    },
    /** Deletes a team and its projects; the server refuses one that still files documents. */
    async deleteTeam(teamId: string): Promise<void> {
      await contract.deleteTeam({ params: { teamId } })
    },
    listTeamMembers(teamId: string): Promise<TeamMembers> {
      return contract.teamMembers({ params: { teamId } })
    },
    async putTeamMember(teamId: string, userId: string, role: AccessRole): Promise<void> {
      await contract.putTeamMember({ params: { teamId, userId }, body: { role } })
    },
    /** Takes someone out of a team; with the person's own ID, leaves it. */
    async removeTeamMember(teamId: string, userId: string): Promise<void> {
      await contract.removeTeamMember({ params: { teamId, userId } })
    },
    async putTeamGroup(teamId: string, groupId: string, role: AccessRole): Promise<void> {
      await contract.putTeamGroup({ params: { teamId, groupId }, body: { role } })
    },
    async removeTeamGroup(teamId: string, groupId: string): Promise<void> {
      await contract.removeTeamGroup({ params: { teamId, groupId } })
    },
    /** Joins an open team, or asks to join a closed one. */
    async joinTeam(teamId: string): Promise<TeamSummary> {
      return (await contract.joinTeam({ params: { teamId } })).team
    },
    async declineTeamJoinRequest(teamId: string, userId: string): Promise<void> {
      await contract.declineJoinRequest({ params: { teamId, userId } })
    },

    /**
     * What the person starred in a workspace, files (canvases included) and projects, newest star
     * first: only what they can still open, and nothing in Trash.
     */
    async listStarred(workspaceId: string): Promise<StarredItem[]> {
      return (await contract.starred({ params: { workspaceId } })).items
    },
    /** Stars a file or project; starring one again changes nothing. A starred item is a target. */
    async star(target: StarTarget): Promise<void> {
      if (target.type === 'document') {
        await contract.starDocument({ params: { documentId: target.id } })
      } else await contract.starProject({ params: { projectId: target.id } })
    },
    async unstar(target: StarTarget): Promise<void> {
      if (target.type === 'document') {
        await contract.unstarDocument({ params: { documentId: target.id } })
      } else await contract.unstarProject({ params: { projectId: target.id } })
    },

    async createProject(teamId: string, input: CreateProjectInput): Promise<ProjectSummary> {
      return (await contract.createProject({ params: { teamId }, body: input })).project
    },
    async updateProject(projectId: string, input: UpdateProjectInput): Promise<ProjectSummary> {
      return (await contract.updateProject({ params: { projectId }, body: input })).project
    },
    async deleteProject(projectId: string): Promise<void> {
      await contract.deleteProject({ params: { projectId } })
    },
    listProjectMembers(projectId: string): Promise<ProjectMembers> {
      return contract.projectMembers({ params: { projectId } })
    },
    async putProjectMember(projectId: string, userId: string, role: AccessRole): Promise<void> {
      await contract.putProjectMember({ params: { projectId, userId }, body: { role } })
    },
    async removeProjectMember(projectId: string, userId: string): Promise<void> {
      await contract.removeProjectMember({ params: { projectId, userId } })
    },
    async putProjectGroup(projectId: string, groupId: string, role: AccessRole): Promise<void> {
      await contract.putProjectGroup({ params: { projectId, groupId }, body: { role } })
    },
    async removeProjectGroup(projectId: string, groupId: string): Promise<void> {
      await contract.removeProjectGroup({ params: { projectId, groupId } })
    },

    /** Files a document under a project, or among the drafts with null. */
    async moveDocument(documentId: string, projectId: string | null): Promise<void> {
      await contract.moveDocument({ params: { documentId }, body: { projectId } })
    },
    async listDocumentGroups(documentId: string): Promise<DocumentGroupGrant[]> {
      return (await contract.documentGroups({ params: { documentId } })).groups
    },
    async putDocumentGroup(
      documentId: string,
      groupId: string,
      permission: DocumentPermission
    ): Promise<void> {
      await contract.putDocumentGroup({ params: { documentId, groupId }, body: { permission } })
    },
    async removeDocumentGroup(documentId: string, groupId: string): Promise<void> {
      await contract.removeDocumentGroup({ params: { documentId, groupId } })
    },
    /** Shares the library published from a team's file with the whole workspace, or not. */
    async setLibraryVisibility(documentId: string, workspaceWide: boolean): Promise<void> {
      await contract.libraryVisibility({ params: { documentId }, body: { workspaceWide } })
    },

    listGroups(workspaceId: string): Promise<UserGroups> {
      return contract.groups({ params: { workspaceId } })
    },
    async createGroup(workspaceId: string, input: CreateUserGroupInput): Promise<UserGroup> {
      return (await contract.createGroup({ params: { workspaceId }, body: input })).group
    },
    async updateGroup(groupId: string, input: UpdateUserGroupInput): Promise<UserGroup> {
      return (await contract.updateGroup({ params: { groupId }, body: input })).group
    },
    async deleteGroup(groupId: string): Promise<void> {
      await contract.deleteGroup({ params: { groupId } })
    },
    async addGroupMember(groupId: string, userId: string): Promise<void> {
      await contract.addGroupMember({ params: { groupId, userId } })
    },
    async removeGroupMember(groupId: string, userId: string): Promise<void> {
      await contract.removeGroupMember({ params: { groupId, userId } })
    },

    getWorkspaceSignIn(workspaceId: string): Promise<WorkspaceSignIn> {
      return contract.signIn({ params: { workspaceId } })
    },
    updateWorkspaceSignIn(
      workspaceId: string,
      domainJoinRole: WorkspaceRole
    ): Promise<WorkspaceSignIn> {
      return contract.updateSignIn({ params: { workspaceId }, body: { domainJoinRole } })
    },
    addWorkspaceDomain(workspaceId: string, domain: string): Promise<WorkspaceSignIn> {
      return contract.addDomain({ params: { workspaceId }, body: { domain } })
    },
    removeWorkspaceDomain(workspaceId: string, domain: string): Promise<WorkspaceSignIn> {
      return contract.removeDomain({ params: { workspaceId, domain } })
    },

    async listInviteLinks(workspaceId: string): Promise<InviteLink[]> {
      return (await contract.inviteLinks({ params: { workspaceId } })).links
    },
    createInviteLink(
      workspaceId: string,
      input: CreateInviteLinkInput
    ): Promise<CreatedInviteLink> {
      return contract.createInviteLink({ params: { workspaceId }, body: input })
    },
    async revokeInviteLink(workspaceId: string, linkId: string): Promise<void> {
      await contract.revokeInviteLink({ params: { workspaceId, linkId } })
    },

    /** A page of the workspace's audit log, newest first; for its administrators. */
    readWorkspaceAudit(
      workspaceId: string,
      query: Omit<WorkspaceAuditQuery, 'limit'> & { limit?: number } = {}
    ): Promise<WorkspaceAuditPage> {
      const { limit, ...rest } = query
      return contract.audit({
        params: { workspaceId },
        query: { ...rest, ...(limit === undefined ? {} : { limit: String(limit) }) }
      })
    }
  }
}
