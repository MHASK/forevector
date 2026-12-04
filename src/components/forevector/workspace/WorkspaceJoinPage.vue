<!--
  Forevector: joining a workspace from an invitation waiting for the account, as the workspace
  menu lists them: which workspace, who invited, and the role it gives; Join opens it on Home.
-->
<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { useRouter } from 'vue-router'

import type { PendingWorkspaceInvitation, WorkspaceRole } from '@open-pencil/cloud/contract'
import { useMessages } from '@open-pencil/vue/i18n'

import { useInvitationTimeLeft } from '@/app/forevector/workspace-setup/expires'
import {
  acceptPendingWorkspaceInvitation,
  type JoinFailure
} from '@/app/forevector/workspace-setup/join'
import { closeWorkspaceSetup } from '@/app/forevector/workspace-setup/state'
import { openHomeLocation } from '@/app/shell/menu/navigation'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import { onboardingAlert } from '@/theme/forevector/onboarding'

import OnboardingHeader from '../onboarding/OnboardingHeader.vue'
import OnboardingShell from '../onboarding/OnboardingShell.vue'
import { onboarding } from '../onboarding/ui'
import { workspaceSetupUI } from './ui'

const { serverId, invitation } = defineProps<{
  serverId: string
  invitation: PendingWorkspaceInvitation
}>()
const router = useRouter()
const t = useMessages('cloud/setup')
const cloud = useMessages('cloud/editor')
const common = useMessages('common')
const ui = onboarding()
const own = workspaceSetupUI()
const busy = shallowRef(false)
const failure = shallowRef<JoinFailure | null>(null)

const roles = computed<Record<WorkspaceRole, string>>(() => ({
  admin: cloud.value.roleAdmin,
  editor: cloud.value.roleEditor,
  viewer: cloud.value.roleViewer
}))
const nav = computed(() => [{ id: 'join', label: t.value.stepJoin }])
const expiresIn = useInvitationTimeLeft(() => invitation.expiresAt)
const description = computed(() =>
  invitation.inviterName
    ? t.value.joinDescription({ name: invitation.inviterName })
    : t.value.joinDescriptionNoName
)
const failureText = computed(() => {
  if (failure.value === 'gone') return cloud.value.invitationUnavailableDescriptionNoName
  return failure.value ? t.value.failedUnavailable : null
})

async function join(): Promise<void> {
  if (busy.value) return
  busy.value = true
  failure.value = null
  try {
    const outcome = await acceptPendingWorkspaceInvitation(serverId, invitation.id)
    if ('failure' in outcome) {
      failure.value = outcome.failure
      return
    }
    openHomeLocation(router, { kind: 'workspace', id: outcome.workspaceId })
    closeWorkspaceSetup()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <OnboardingShell :steps="nav" :current="0" :furthest="0" page-key="join" :label="t.joinWorkspace">
    <template #bar>
      <AppButton
        variant="ghost"
        size="sm"
        :class="own.close()"
        :disabled="busy"
        @click="closeWorkspaceSetup"
      >
        {{ common.close }}
      </AppButton>
    </template>
    <OnboardingHeader
      :title="t.joinTitle({ workspace: invitation.workspaceName })"
      :description="description"
    />
    <div :class="ui.section()">
      <div :class="ui.rows()">
        <div :class="[ui.rowInner(), 'p-4']">
          <span :class="ui.avatar()" aria-hidden="true">{{
            invitation.workspaceName.slice(0, 1)
          }}</span>
          <span :class="ui.rowLabel()">{{ invitation.workspaceName }}</span>
          <small :class="ui.rowNote()">{{ roles[invitation.role] }}</small>
        </div>
      </div>
      <small :class="ui.small()" data-test-id="workspace-join-details">
        <template v-if="invitation.recipientHint">
          {{ cloud.invitationSentTo({ recipient: invitation.recipientHint }) }}
          <template v-if="expiresIn"> · </template>
        </template>
        <template v-if="expiresIn">{{
          cloud.invitationExpiresIn({ duration: expiresIn })
        }}</template>
      </small>
    </div>
    <AppAlert
      v-if="failureText"
      tone="error"
      :heading="failureText"
      :ui="onboardingAlert"
      data-test-id="workspace-join-failure"
    />
    <div :class="own.actions()">
      <AppButton
        v-if="failure !== 'gone'"
        color="primary"
        variant="solid"
        size="md"
        :loading="busy"
        data-test-id="workspace-join"
        @click="join"
      >
        {{ t.join }}
      </AppButton>
      <AppButton variant="outline" size="md" :disabled="busy" @click="closeWorkspaceSetup">
        {{ cloud.notNow }}
      </AppButton>
    </div>
  </OnboardingShell>
</template>
