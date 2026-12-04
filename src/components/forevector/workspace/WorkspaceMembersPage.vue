<!--
  Forevector: the workspace's Members page: inviting people with a role, who is in the workspace
  with when they joined, and who hasn't joined yet, as the Members dialog's first two tabs were.
  Administrators invite, change roles, remove people, and send again or withdraw invitations.
-->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { WorkspaceMembers, WorkspaceRole } from '@open-pencil/cloud/contract'
import { useMessages } from '@open-pencil/vue/i18n'

import {
  changeWorkspaceRole,
  inviteToWorkspace,
  lastInvitation,
  lastResent,
  membersBusy,
  membersFailure,
  membersLoading,
  membersSelf,
  membersWorkspace,
  removeWorkspaceMember,
  resendWorkspaceInvitation,
  revokeWorkspaceInvitation,
  workspaceMembers
} from '@/app/cloud/workspaces/manage'
import { useDateFormat } from '@/app/i18n/date'
import AccountAvatar from '@/components/presence/AccountAvatar.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppCopyButton from '@/components/ui/button/AppCopyButton.vue'
import AppConfirmationDialog from '@/components/ui/dialog/AppConfirmationDialog.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import { useHeldContent } from '@/components/ui/overlay/held'
import AppSelect from '@/components/ui/select/AppSelect.vue'

import {
  useRoleDescriptions,
  useRoleOptions,
  useWorkspaceFailureText,
  workspacePagesUI
} from './ui'

const MEMBER_SEARCH_THRESHOLD = 8

const ui = workspacePagesUI()
const cloud = useMessages('cloud/editor')
const common = useMessages('common')
const dates = useDateFormat()
const failureText = useWorkspaceFailureText()
const roleOptions = useRoleOptions()
const roleDescriptions = useRoleDescriptions()

const email = ref('')
const role = ref<WorkspaceRole>('editor')
const search = ref('')
watch(membersWorkspace, () => {
  email.value = ''
  search.value = ''
})

const canManage = computed(() => membersWorkspace.value?.role === 'admin')
const roleLabels = computed<Record<WorkspaceRole, string>>(() => ({
  admin: cloud.value.roleAdmin,
  editor: cloud.value.roleEditor,
  viewer: cloud.value.roleViewer
}))
const memberOptions = computed(() => [
  ...roleOptions.value,
  { value: 'remove' as const, label: cloud.value.shareRemoveAccess }
])
const allMembers = computed(() => workspaceMembers.value?.members ?? [])
const invitations = computed(() =>
  canManage.value ? (workspaceMembers.value?.invitations ?? []) : []
)
const shownMembers = computed(() => {
  const query = search.value.trim().toLowerCase()
  if (!query) return allMembers.value
  return allMembers.value.filter(
    (member) =>
      member.name.toLowerCase().includes(query) || member.email.toLowerCase().includes(query)
  )
})

function invitationDetail(invitation: WorkspaceMembers['invitations'][number]): string {
  const date = dates.format(invitation.invitedAt, 'day')
  const inviter = invitation.invitedBy.name
  const sent = inviter
    ? cloud.value.invitationSentBy({ date, name: inviter })
    : cloud.value.invitationSent({ date })
  const expires = cloud.value.shareInvitationExpires({
    date: dates.format(invitation.expiresAt, 'day')
  })
  return `${sent} · ${expires}`
}

const removing = ref<{ userId: string; name: string } | null>(null)
const removingShown = useHeldContent(removing)
const workspaceName = computed(() => membersWorkspace.value?.name ?? '')

function changeMember(userId: string, name: string, next: WorkspaceRole | 'remove'): void {
  if (next === 'remove') removing.value = { userId, name }
  else void changeWorkspaceRole(userId, next)
}

function confirmRemove(): void {
  const pending = removing.value
  removing.value = null
  if (pending) void removeWorkspaceMember(pending.userId)
}

async function invite(): Promise<void> {
  const address = email.value.trim()
  if (!address) return
  if (await inviteToWorkspace(address, role.value)) email.value = ''
}
</script>

<template>
  <SettingsSection intro>
    <template #title>{{ cloud.homeMembers }}</template>
    <template #description>{{ cloud.membersDescription }}</template>
  </SettingsSection>

  <AppAlert
    v-if="membersFailure"
    tone="error"
    :heading="failureText(membersFailure) ?? ''"
    data-test-id="workspace-members-failure"
  />

  <SettingsSection v-if="canManage">
    <template #title>{{ cloud.invitePeople }}</template>
    <div :class="ui.stack()">
      <form :class="ui.inline()" novalidate @submit.prevent="invite">
        <AppInput
          v-model="email"
          type="email"
          size="md"
          autocomplete="off"
          :class="ui.grow()"
          :aria-label="cloud.inviteEmail"
          :placeholder="cloud.inviteEmailPlaceholder"
          :disabled="membersBusy"
          data-test-id="workspace-members-invite-email"
        />
        <AppSelect
          v-model="role"
          :label="cloud.inviteRole"
          :options="roleOptions"
          size="md"
          :ui="{ trigger: ui.roleSelect(), item: ui.roleItem() }"
        >
          <template #option="{ option }">
            <span class="flex flex-col">
              <span>{{ option.label }}</span>
              <span class="text-2xs text-muted">{{ roleDescriptions[option.value] }}</span>
            </span>
          </template>
        </AppSelect>
        <AppButton
          type="submit"
          variant="outline"
          size="md"
          :disabled="membersBusy || !email.trim()"
        >
          {{ cloud.invite }}
        </AppButton>
      </form>
      <div v-if="lastInvitation" :class="ui.sent()">
        <p :class="ui.note()">{{ cloud.invitationSentNote }}</p>
        <AppCopyButton
          :value="lastInvitation.link"
          :label="cloud.copyInvitationLink"
          :copied-label="common.copied"
          size="sm"
          variant="outline"
        >
          <template #icon><icon-lucide-link aria-hidden="true" /></template>
        </AppCopyButton>
      </div>
    </div>
  </SettingsSection>

  <SettingsSection>
    <template #title>{{ cloud.membersTab }}</template>
    <div :class="ui.stack()">
      <AppInput
        v-if="allMembers.length > MEMBER_SEARCH_THRESHOLD"
        v-model="search"
        type="search"
        size="md"
        :placeholder="cloud.searchMembers"
        :aria-label="cloud.searchMembers"
      >
        <template #leading><icon-lucide-search class="size-3.5" /></template>
      </AppInput>
      <p v-if="membersLoading" :class="ui.note()" role="status">{{ cloud.membersLoading }}</p>
      <p v-else-if="search.trim() && shownMembers.length === 0" :class="ui.note()">
        {{ cloud.noMembersMatch }}
      </p>
      <ul v-else :class="ui.list()" data-test-id="workspace-members-list">
        <li v-for="member in shownMembers" :key="member.userId" :class="ui.row()">
          <AccountAvatar :id="member.userId" :name="member.name" :image="member.image" />
          <span :class="ui.person()">
            <span :class="ui.name()">
              {{ member.name }}
              <span v-if="member.userId === membersSelf" :class="ui.you()">{{ common.you }}</span>
            </span>
            <span :class="ui.detail()">
              {{ member.email }} ·
              {{ cloud.memberJoined({ date: dates.format(member.joinedAt, 'date') }) }}
            </span>
          </span>
          <AppSelect
            v-if="canManage"
            :model-value="member.role"
            :label="cloud.memberRole({ name: member.name })"
            :options="member.userId === membersSelf ? roleOptions : memberOptions"
            size="md"
            :disabled="membersBusy"
            :ui="{ trigger: ui.roleSelect() }"
            @update:model-value="(next) => changeMember(member.userId, member.name, next)"
          />
          <span v-else :class="ui.role()">{{ roleLabels[member.role] }}</span>
        </li>
      </ul>
    </div>
  </SettingsSection>

  <SettingsSection v-if="canManage">
    <template #title>{{ cloud.invitedTab }}</template>
    <template v-if="!invitations.length" #description>{{
      cloud.noInvitationsDescription
    }}</template>
    <ul v-if="invitations.length" :class="ui.list()" data-test-id="workspace-members-invited">
      <li v-for="invitation in invitations" :key="invitation.id" :class="ui.row()">
        <span :class="ui.icon()" aria-hidden="true"><icon-lucide-mail /></span>
        <span :class="ui.person()">
          <span :class="ui.name()" dir="ltr">{{ invitation.email }}</span>
          <span :class="ui.detail()">{{ invitationDetail(invitation) }}</span>
        </span>
        <span :class="ui.role()">{{ roleLabels[invitation.role] }}</span>
        <AppCopyButton
          v-if="lastResent?.invitationId === invitation.id"
          icon
          :value="lastResent.link"
          :label="cloud.copyInvitationLink"
          :copied-label="common.copied"
        >
          <template #icon><icon-lucide-link class="size-3" aria-hidden="true" /></template>
        </AppCopyButton>
        <AppButton
          v-else
          size="xs"
          variant="link"
          :disabled="membersBusy"
          @click="resendWorkspaceInvitation(invitation.id)"
        >
          {{ cloud.resendInvitation }}
        </AppButton>
        <AppButton
          size="xs"
          variant="link"
          :disabled="membersBusy"
          @click="revokeWorkspaceInvitation(invitation.id)"
        >
          {{ cloud.revokeInvitation }}
        </AppButton>
      </li>
    </ul>
  </SettingsSection>

  <AppConfirmationDialog
    :open="removing !== null"
    tone="danger"
    :heading="
      cloud.removeMemberHeading({ name: removingShown?.name ?? '', workspace: workspaceName })
    "
    :description="cloud.removeMemberDescription"
    :confirm-label="cloud.removeMemberConfirm"
    @update:open="(isOpen) => !isOpen && (removing = null)"
    @confirm="confirmRemove"
  />
</template>
