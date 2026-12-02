<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { cloudConnection } from '@/app/cloud/sessions/connection'
import {
  addDomain,
  admin,
  auditEvents,
  auditFilter,
  auditLoading,
  auditNext,
  createdLink,
  createInviteLink,
  filterAudit,
  inviteLinks,
  pageAudit,
  removeDomain,
  revokeInviteLink,
  setDomainJoinRole,
  signIn
} from '@/app/cloud/teams/admin'
import { workspaceBrowser } from '@/app/cloud/teams/browser'
import { teamFailureText, type TeamFailure } from '@/app/cloud/teams/client'
import {
  addGroupMember,
  createGroup,
  declineRequest,
  deleteGroup,
  groups,
  removeGroup,
  removeGroupMember,
  removePerson,
  renameGroup,
  roleHolders,
  roles,
  setGroupRole,
  setPersonRole,
  workspaceGroups,
  workspacePeople
} from '@/app/cloud/teams/members'
import {
  confirmDelete,
  deleting,
  moveDestinations,
  moving,
  naming,
  submitMove,
  submitName
} from '@/app/cloud/teams/structure'
import AppConfirmationDialog from '@/components/ui/dialog/AppConfirmationDialog.vue'
import { useHeldContent } from '@/components/ui/overlay/held'

import CloudGroupsDialog from './CloudGroupsDialog.vue'
import CloudMoveDocumentDialog from './CloudMoveDocumentDialog.vue'
import CloudRoleMembersDialog from './CloudRoleMembersDialog.vue'
import CloudTeamNameDialog from './CloudTeamNameDialog.vue'
import CloudWorkspaceAdminDialog from './CloudWorkspaceAdminDialog.vue'

/**
 * Forevector: the dialogs that manage a workspace's teams, projects, groups, and settings, for
 * whichever place in Home's sidebar opened them.
 */
const t = useMessages('cloud/teams')
const failure = (kind: TeamFailure | null) => (kind ? teamFailureText(t.value, kind) : null)

const nameTarget = useHeldContent(naming.target, naming.open)
const deleteTarget = useHeldContent(deleting.target, deleting.open)
const deleteWords = computed(() => {
  const subject = deleteTarget.value?.subject
  if (!subject) return { heading: '', description: '', confirm: '' }
  return subject.kind === 'team'
    ? {
        heading: t.value.deleteHeading({ name: subject.team.name }),
        description: t.value.deleteTeamDescription,
        confirm: t.value.deleteTeam
      }
    : {
        heading: t.value.deleteHeading({ name: subject.project.name }),
        description: t.value.deleteProjectDescription,
        confirm: t.value.deleteProject
      }
})

const moveTarget = useHeldContent(moving.target, moving.open)
const destinations = computed(() => {
  const target = moveTarget.value
  return target ? moveDestinations(workspaceBrowser(target.serverId, target.workspaceId)) : []
})

const roleTarget = useHeldContent(roles.target, roles.open)
const roleWords = computed(() => {
  const subject = roleTarget.value?.subject
  if (!subject) return { heading: '', description: '', canManage: false }
  return subject.kind === 'team'
    ? {
        heading: t.value.teamMembersHeading({ name: subject.team.name }),
        description: t.value.teamMembersDescription,
        canManage: subject.team.canManage
      }
    : {
        heading: t.value.projectMembersHeading({ name: subject.project.name }),
        description: t.value.projectMembersDescription,
        canManage: subject.project.canManage
      }
})
const self = computed(() => {
  const target = roleTarget.value
  return target ? (cloudConnection(target.serverId).account?.id ?? null) : null
})
const groupChoices = computed(() =>
  (workspaceGroups.value?.groups ?? []).map((group) => ({
    id: group.id,
    name: group.name,
    memberCount: group.members.length
  }))
)

const adminTarget = useHeldContent(admin.target, admin.open)
const adminWorkspace = computed(() => {
  const target = adminTarget.value
  if (!target) return { name: '', teams: [] }
  const workspace = cloudConnection(target.serverId).workspaces.find(
    (entry) => entry.id === target.workspaceId
  )
  return {
    name: workspace?.name ?? '',
    teams: workspaceBrowser(target.serverId, target.workspaceId)?.teams ?? []
  }
})
</script>

<template>
  <CloudTeamNameDialog
    v-model:open="naming.open.value"
    :subject="nameTarget?.subject ?? null"
    :busy="naming.busy.value"
    :error="failure(naming.failure.value)"
    @submit="submitName"
  />
  <AppConfirmationDialog
    v-model:open="deleting.open.value"
    tone="danger"
    :heading="deleteWords.heading"
    :description="deleteWords.description"
    :confirm-label="deleteWords.confirm"
    :confirm-loading="deleting.busy.value"
    @confirm="confirmDelete"
  />
  <CloudMoveDocumentDialog
    v-model:open="moving.open.value"
    :name="moveTarget?.subject.name"
    :current="moveTarget?.subject.projectId ?? null"
    :destinations="destinations"
    :busy="moving.busy.value"
    :loading="moving.loading.value"
    :error="failure(moving.failure.value)"
    @move="submitMove"
  />
  <CloudRoleMembersDialog
    v-model:open="roles.open.value"
    :heading="roleWords.heading"
    :description="roleWords.description"
    :holders="roleHolders"
    :people="workspacePeople"
    :groups="groupChoices"
    :can-manage="roleWords.canManage"
    :self="self"
    :loading="roles.loading.value"
    :busy="roles.busy.value"
    :error="failure(roles.failure.value)"
    @set-person="setPersonRole"
    @remove-person="removePerson"
    @set-group="setGroupRole"
    @remove-group="removeGroup"
    @decline="declineRequest"
  />
  <CloudGroupsDialog
    v-model:open="groups.open.value"
    :groups="workspaceGroups"
    :people="workspacePeople"
    :loading="groups.loading.value"
    :busy="groups.busy.value"
    :error="failure(groups.failure.value)"
    @create="(name) => createGroup(name, '')"
    @rename="renameGroup"
    @delete="deleteGroup"
    @add-member="addGroupMember"
    @remove-member="removeGroupMember"
  />
  <CloudWorkspaceAdminDialog
    v-model:open="admin.open.value"
    :workspace-name="adminWorkspace.name"
    :sign-in="signIn"
    :links="inviteLinks"
    :created="createdLink"
    :teams="adminWorkspace.teams"
    :audit="auditEvents"
    :audit-filter="auditFilter"
    :audit-has-more="auditNext !== null"
    :audit-loading="auditLoading"
    :loading="admin.loading.value"
    :busy="admin.busy.value"
    :error="failure(admin.failure.value)"
    @add-domain="addDomain"
    @remove-domain="removeDomain"
    @join-role="setDomainJoinRole"
    @create-link="createInviteLink"
    @revoke-link="revokeInviteLink"
    @filter-audit="filterAudit"
    @more-audit="pageAudit(true)"
  />
</template>
