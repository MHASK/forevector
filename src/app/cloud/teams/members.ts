import { shallowRef } from 'vue'

import type {
  AccessPerson,
  AccessRole,
  ProjectSummary,
  TeamMembers,
  TeamSummary,
  UserGroups
} from '@open-pencil/cloud/contract'

import { teamsChanged } from './browser'
import { teamDialog, type TeamClient, type WorkspaceRef } from './client'

/**
 * Forevector: who holds a role in a team or a project, directly or through a group, and the
 * workspace's groups themselves.
 */

/** Everyone in the workspace, whom a team, project, or group may add. */
export const workspacePeople = shallowRef<AccessPerson[]>([])
/** The workspace's groups, and whether the person may change them. */
export const workspaceGroups = shallowRef<UserGroups | null>(null)

async function loadWorkspace(client: TeamClient, workspaceId: string) {
  const [members, groups] = await Promise.all([
    client.listWorkspaceMembers(workspaceId),
    client.listGroups(workspaceId)
  ])
  workspacePeople.value = members.members.map((member) => ({
    userId: member.userId,
    name: member.name,
    email: member.email,
    image: member.image ?? null
  }))
  workspaceGroups.value = groups
}

// Team and project roles

export type RoleSubject =
  | { kind: 'team'; team: TeamSummary }
  | { kind: 'project'; project: ProjectSummary }

export const roles = teamDialog<WorkspaceRef & { subject: RoleSubject }>()
/** The people and groups with a role, and for a team, who asked to join it. */
export const roleHolders = shallowRef<TeamMembers | null>(null)

async function loadRoles(client: TeamClient, subject: RoleSubject) {
  roleHolders.value =
    subject.kind === 'team'
      ? await client.listTeamMembers(subject.team.id)
      : { ...(await client.listProjectMembers(subject.project.id)), requests: [] }
}

export function openRoles(place: WorkspaceRef, subject: RoleSubject): void {
  roleHolders.value = null
  void roles.show({ ...place, subject }, async (client, target) => {
    await Promise.all([loadRoles(client, subject), loadWorkspace(client, target.workspaceId)])
  })
}

async function changeRoles(action: (client: TeamClient, subject: RoleSubject) => Promise<void>) {
  const done = await roles.run(async (client, { subject }) => {
    await action(client, subject)
    await loadRoles(client, subject)
  })
  const place = roles.target.value
  if (done && place) await teamsChanged(place.serverId, place.workspaceId)
}

export function setPersonRole(userId: string, role: AccessRole): Promise<void> {
  return changeRoles((client, subject) =>
    subject.kind === 'team'
      ? client.putTeamMember(subject.team.id, userId, role)
      : client.putProjectMember(subject.project.id, userId, role)
  )
}

export function removePerson(userId: string): Promise<void> {
  return changeRoles((client, subject) =>
    subject.kind === 'team'
      ? client.removeTeamMember(subject.team.id, userId)
      : client.removeProjectMember(subject.project.id, userId)
  )
}

export function setGroupRole(groupId: string, role: AccessRole): Promise<void> {
  return changeRoles((client, subject) =>
    subject.kind === 'team'
      ? client.putTeamGroup(subject.team.id, groupId, role)
      : client.putProjectGroup(subject.project.id, groupId, role)
  )
}

export function removeGroup(groupId: string): Promise<void> {
  return changeRoles((client, subject) =>
    subject.kind === 'team'
      ? client.removeTeamGroup(subject.team.id, groupId)
      : client.removeProjectGroup(subject.project.id, groupId)
  )
}

/** Turns down someone's request to join a closed team. */
export function declineRequest(userId: string): Promise<void> {
  return changeRoles(async (client, subject) => {
    if (subject.kind === 'team') await client.declineTeamJoinRequest(subject.team.id, userId)
  })
}

// Groups

export const groups = teamDialog<WorkspaceRef>()

export function openGroups(place: WorkspaceRef): void {
  workspaceGroups.value = null
  void groups.show(place, (client, target) => loadWorkspace(client, target.workspaceId))
}

async function changeGroups(action: (client: TeamClient, workspaceId: string) => Promise<void>) {
  const done = await groups.run(async (client, { workspaceId }) => {
    await action(client, workspaceId)
    workspaceGroups.value = await client.listGroups(workspaceId)
  })
  const place = groups.target.value
  if (done && place) await teamsChanged(place.serverId, place.workspaceId)
  return done
}

export function createGroup(name: string, description: string): Promise<boolean> {
  return changeGroups(async (client, workspaceId) => {
    await client.createGroup(workspaceId, {
      name,
      ...(description.trim() ? { description: description.trim() } : {})
    })
  })
}

export function renameGroup(groupId: string, name: string): Promise<boolean> {
  return changeGroups(async (client) => {
    await client.updateGroup(groupId, { name })
  })
}

export function deleteGroup(groupId: string): Promise<boolean> {
  return changeGroups((client) => client.deleteGroup(groupId))
}

export function addGroupMember(groupId: string, userId: string): Promise<boolean> {
  return changeGroups((client) => client.addGroupMember(groupId, userId))
}

export function removeGroupMember(groupId: string, userId: string): Promise<boolean> {
  return changeGroups((client) => client.removeGroupMember(groupId, userId))
}
