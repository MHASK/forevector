<!--
  Forevector: the invite step. An email and a role per row, Editor to start with; a pasted list
  fills a row for each address. Sending lists who was invited above the rows, each with its link
  in case the email doesn't arrive. Inviting can wait: Skip goes on without it.
-->
<script setup lang="ts">
import { computed } from 'vue'

import type { WorkspaceRole } from '@open-pencil/cloud/contract'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import {
  INVITE_ROWS_AT_START,
  type InviteProblem,
  type InviteRow
} from '@/app/forevector/workspace-setup/invites'
import type { WorkspaceSetup } from '@/app/forevector/workspace-setup/use'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppCopyButton from '@/components/ui/button/AppCopyButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import { onboardingAlert } from '@/theme/forevector/onboarding'

import OnboardingHeader from '../onboarding/OnboardingHeader.vue'
import { onboarding } from '../onboarding/ui'
import { useRoleDescriptions, useRoleOptions, useSetupFailureText, workspaceSetupUI } from './ui'

const { setup } = defineProps<{ setup: WorkspaceSetup }>()
const t = useMessages('cloud/setup')
const cloud = useMessages('cloud/editor')
const files = useMessages('files')
const common = useMessages('common')
const ui = onboarding()
const own = workspaceSetupUI()
const failureText = useSetupFailureText()
const roleOptions = useRoleOptions()
const roleDescriptions = useRoleDescriptions()
const roleLabels = computed<Record<WorkspaceRole, string>>(() => ({
  admin: cloud.value.roleAdmin,
  editor: cloud.value.roleEditor,
  viewer: cloud.value.roleViewer
}))

const pending = computed(() =>
  setup.rows.value.flatMap((row, index) => (row.sent ? [] : [{ row, index }]))
)
const sent = computed(() => setup.rows.value.filter((row) => row.sent))
const unsent = computed(() => setup.unsent.value)

function problemText(problem: InviteProblem): string {
  const words: Record<InviteProblem, string> = {
    invalid: t.value.problemInvalid,
    self: t.value.problemSelf,
    'already-member': cloud.value.workspaceAlreadyMember,
    'rate-limited': t.value.problemRateLimited,
    unavailable: t.value.problemUnavailable
  }
  return words[problem]
}

function paste(index: number, event: ClipboardEvent): void {
  const text = event.clipboardData?.getData('text') ?? ''
  if (setup.paste(index, text)) event.preventDefault()
}

function setEmail(index: number, email: string): void {
  setup.setRow(index, { email })
}

function setRole(index: number, role: WorkspaceRole): void {
  setup.setRow(index, { role })
}

function link(row: InviteRow): string {
  return row.link ?? ''
}
</script>

<template>
  <OnboardingHeader
    :title="t.inviteTitle({ workspace: setup.name.value.trim() })"
    :description="t.inviteDescription"
  />

  <div v-if="sent.length" :class="ui.section()">
    <ul :class="ui.rows()" data-test-id="workspace-setup-invited">
      <li v-for="row in sent" :key="row.key" :class="[ui.rowInner(), 'p-4']">
        <span :class="ui.rowIcon()" aria-hidden="true"><icon-lucide-mail /></span>
        <span :class="own.sentEmail()" dir="ltr">{{ row.email }}</span>
        <small :class="ui.rowNote()">{{ roleLabels[row.role] }} · {{ t.invited }}</small>
        <AppCopyButton
          v-if="row.link"
          icon
          :value="link(row)"
          :label="cloud.copyInvitationLink"
          :copied-label="common.copied"
        >
          <template #icon><icon-lucide-link aria-hidden="true" /></template>
        </AppCopyButton>
      </li>
    </ul>
    <small :class="ui.small()">{{ t.inviteSentNote }}</small>
  </div>

  <form
    :class="ui.form()"
    novalidate
    data-test-id="workspace-setup-invite"
    @submit.prevent="setup.sendInvites"
  >
    <div :class="own.invites()">
      <div
        v-for="({ row, index }, position) in pending"
        :key="row.key"
        :class="own.invite()"
        v-test-id="`workspace-setup-invite-row-${position}`"
      >
        <div :class="own.inviteLine()">
          <AppInput
            :model-value="row.email"
            type="email"
            size="md"
            autocomplete="off"
            :class="ui.grow()"
            :aria-label="t.inviteEmail({ number: position + 1 })"
            :placeholder="t.invitePlaceholder"
            :state="row.problem ? 'invalid' : 'idle'"
            :disabled="setup.busy.value"
            :aria-invalid="row.problem ? true : undefined"
            @update:model-value="setEmail(index, String($event))"
            @paste="paste(index, $event)"
          />
          <AppSelect
            :model-value="row.role"
            :label="t.inviteRole({ number: position + 1 })"
            :options="roleOptions"
            size="md"
            :disabled="setup.busy.value"
            :ui="{ trigger: own.inviteRole() }"
            @update:model-value="setRole(index, $event)"
          >
            <template #option="{ option }">
              <span class="flex flex-col">
                <span>{{ option.label }}</span>
                <span class="text-2xs text-muted">{{ roleDescriptions[option.value] }}</span>
              </span>
            </template>
          </AppSelect>
          <IconButton
            v-if="row.email || position >= INVITE_ROWS_AT_START"
            size="md"
            :label="t.removeRow({ number: position + 1 })"
            :disabled="setup.busy.value"
            @click="setup.removeRow(index)"
          >
            <icon-lucide-x />
          </IconButton>
          <span v-else :class="own.removeSpace()" aria-hidden="true" />
        </div>
        <small v-if="row.problem" :class="own.problem()" role="alert">
          {{ problemText(row.problem) }}
        </small>
      </div>
    </div>

    <div :class="ui.inline()">
      <AppButton
        variant="ghost"
        size="sm"
        :disabled="setup.busy.value"
        data-test-id="workspace-setup-invite-add"
        @click="setup.addRow"
      >
        <template #leading><icon-lucide-plus /></template>
        {{ t.addAnother }}
      </AppButton>
    </div>

    <AppAlert
      v-if="setup.failure.value"
      tone="error"
      :heading="failureText(setup.failure.value) ?? ''"
      :ui="onboardingAlert"
    />

    <div :class="own.actions()">
      <AppButton
        v-if="!unsent && sent.length"
        color="primary"
        variant="solid"
        size="md"
        data-test-id="workspace-setup-invite-continue"
        @click="setup.skip"
      >
        {{ cloud.continue }}
        <template #trailing><icon-lucide-arrow-right data-direction="reading" /></template>
      </AppButton>
      <AppButton
        v-else
        type="submit"
        color="primary"
        variant="solid"
        size="md"
        :loading="setup.busy.value"
        :disabled="!unsent"
        data-test-id="workspace-setup-invite-send"
      >
        {{ t.sendInvites }}
      </AppButton>
      <AppButton
        v-if="unsent || !sent.length"
        variant="outline"
        size="md"
        :disabled="setup.busy.value"
        data-test-id="workspace-setup-invite-skip"
        @click="setup.skip"
      >
        {{ sent.length ? cloud.continue : files.onboardingSkipForNow }}
      </AppButton>
    </div>
  </form>
</template>
