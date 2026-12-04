<!--
  Forevector: an invitation link to a workspace, opened in the browser or handed to the desktop
  app, in the first run's frame rather than a dialog: which workspace, who invited, the role, and
  the one step left: join, sign in to its server first, or switch to the invited account. A
  server the app has never used gets a warning before anyone signs in to it.
-->
<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'

import type { WorkspaceRole } from '@open-pencil/cloud/contract'
import { useMessages } from '@open-pencil/vue/i18n'

import {
  acceptCloudInvitation,
  cloudInvitation,
  cloudInvitationAccount,
  cloudInvitationState,
  dismissCloudInvitation,
  openCloudInvitationInDesktop,
  signInForCloudInvitation,
  switchCloudInvitationAccount
} from '@/app/cloud/invitations/flow'
import { canOfferDesktopApp } from '@/app/cloud/links'
import { useInvitationTimeLeft } from '@/app/forevector/workspace-setup/expires'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import { onboardingAlert } from '@/theme/forevector/onboarding'

import OnboardingHeader from '../onboarding/OnboardingHeader.vue'
import OnboardingShell from '../onboarding/OnboardingShell.vue'
import { onboarding } from '../onboarding/ui'
import { workspaceSetupUI } from './ui'

const router = useRouter()
const t = useMessages('cloud/setup')
const cloud = useMessages('cloud/editor')
const common = useMessages('common')
const ui = onboarding()
const own = workspaceSetupUI()

const invitation = computed(() => {
  const current = cloudInvitation.value
  return current?.kind === 'workspace' ? current : null
})
const state = computed(() => cloudInvitationState.value)
const offerDesktop = canOfferDesktopApp()

const roles = computed<Record<WorkspaceRole, string>>(() => ({
  admin: cloud.value.roleAdmin,
  editor: cloud.value.roleEditor,
  viewer: cloud.value.roleViewer
}))
const nav = computed(() => [{ id: 'join', label: t.value.stepJoin }])

const expiresIn = useInvitationTimeLeft(() => invitation.value?.expiresAt)

const title = computed(() => {
  if (state.value === 'unavailable') return cloud.value.invitationUnavailableHeading
  const current = invitation.value
  return current
    ? t.value.joinTitle({ workspace: current.workspaceName })
    : cloud.value.invitationOpening
})
const description = computed(() => {
  const current = invitation.value
  if (!current) return undefined
  if (state.value === 'unavailable') {
    return cloud.value.invitationUnavailableDescription({ name: current.inviterName })
  }
  return t.value.joinLinkDescription({ name: current.inviterName, host: current.host })
})
const account = computed(() => cloudInvitationAccount.value)
</script>

<template>
  <OnboardingShell
    :steps="nav"
    :current="0"
    :furthest="0"
    page-key="invitation"
    :label="t.joinWorkspace"
  >
    <template #bar>
      <AppButton
        variant="ghost"
        size="sm"
        :class="own.close()"
        :disabled="state === 'accepting'"
        @click="dismissCloudInvitation"
      >
        {{ common.close }}
      </AppButton>
    </template>
    <OnboardingHeader :title="title" :description="description" />

    <template v-if="invitation && state !== 'unavailable'">
      <div :class="ui.section()">
        <div :class="ui.rows()">
          <div :class="[ui.rowInner(), 'p-4']">
            <span :class="ui.avatar()" aria-hidden="true">
              {{ invitation.workspaceName.slice(0, 1) }}
            </span>
            <span :class="ui.rowLabel()">{{ invitation.workspaceName }}</span>
            <small :class="ui.rowNote()">{{ roles[invitation.role] }}</small>
          </div>
        </div>
        <small :class="ui.small()">
          {{ cloud.invitationSentTo({ recipient: invitation.recipientHint }) }} ·
          {{ cloud.invitationExpiresIn({ duration: expiresIn }) }}
        </small>
      </div>

      <AppAlert
        v-if="state === 'sign-in' && invitation.unknownServer"
        tone="warning"
        :heading="cloud.unknownServerHeading({ host: invitation.host })"
        :description="cloud.unknownServerWorkspaceDescription"
      />
      <AppAlert
        v-else-if="state === 'wrong-account' && account"
        tone="error"
        :heading="
          cloud.wrongAccountDescription({
            email: account.email,
            recipient: invitation.recipientHint
          })
        "
        :ui="onboardingAlert"
        data-test-id="workspace-invitation-wrong-account"
      />
    </template>
    <p v-else-if="state === 'loading'" :class="ui.small()" role="status">
      {{ cloud.invitationChecking }}
    </p>

    <div :class="own.actions()">
      <template v-if="state === 'unavailable'">
        <AppButton variant="outline" size="md" @click="dismissCloudInvitation">
          {{ common.close }}
        </AppButton>
      </template>
      <template v-else>
        <AppButton
          v-if="state === 'sign-in'"
          color="primary"
          variant="solid"
          size="md"
          data-test-id="workspace-invitation-sign-in"
          @click="signInForCloudInvitation"
        >
          {{ t.signInToJoin }}
        </AppButton>
        <AppButton
          v-else-if="state === 'wrong-account'"
          color="primary"
          variant="solid"
          size="md"
          @click="switchCloudInvitationAccount"
        >
          {{ cloud.useAnotherAccount }}
        </AppButton>
        <AppButton
          v-else
          color="primary"
          variant="solid"
          size="md"
          :disabled="state === 'loading'"
          :loading="state === 'accepting'"
          data-test-id="workspace-invitation-join"
          @click="acceptCloudInvitation(router)"
        >
          {{ t.join }}
        </AppButton>
        <AppButton
          variant="outline"
          size="md"
          :disabled="state === 'accepting'"
          @click="dismissCloudInvitation"
        >
          {{ cloud.notNow }}
        </AppButton>
        <AppButton
          v-if="offerDesktop"
          variant="ghost"
          size="md"
          :disabled="state === 'accepting'"
          data-test-id="workspace-invitation-desktop"
          @click="openCloudInvitationInDesktop"
        >
          <template #leading><icon-lucide-monitor /></template>
          {{ cloud.openInDesktopApp }}
        </AppButton>
      </template>
    </div>
  </OnboardingShell>
</template>
