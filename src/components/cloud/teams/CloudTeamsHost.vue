<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { cloudConnection } from '@/app/cloud/sessions/connection'
import { workspaceBrowser } from '@/app/cloud/teams/browser'
import { teamFailureText, type TeamFailure } from '@/app/cloud/teams/client'
import {
  declineRequest,
  removeGroup,
  removePerson,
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

import CloudMoveDocumentDialog from './CloudMoveDocumentDialog.vue'
import CloudRoleMembersDialog from './CloudRoleMembersDialog.vue'
import CloudTeamNameDialog from './CloudTeamNameDialog.vue'

/**
 * Forevector: the dialogs that manage a workspace's teams and projects, for whichever place in
 * Home's sidebar opened them. Groups and the workspace's settings are pages of the workspace
 * window (`components/forevector/workspace/WorkspaceWindow.vue`).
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
</template>
