<!--
  Forevector: the workspace's General page: its name, which administrators change, then leaving
  it and, for administrators, deleting it, each asked once more; deleting asks for the name.
-->
<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  deleteWorkspace,
  leaveWorkspace,
  membersBusy,
  membersFailure,
  membersWorkspace,
  renameWorkspace
} from '@/app/cloud/workspaces/manage'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppConfirmationDialog from '@/components/ui/dialog/AppConfirmationDialog.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import { useHeldContent } from '@/components/ui/overlay/held'

import { useWorkspaceFailureText, workspacePagesUI } from './ui'

const ui = workspacePagesUI()
const t = useMessages('cloud/setup')
const cloud = useMessages('cloud/editor')
const failureText = useWorkspaceFailureText()
const id = useId()

const workspaceName = computed(() => membersWorkspace.value?.name ?? '')
const canManage = computed(() => membersWorkspace.value?.role === 'admin')
const name = ref(workspaceName.value)
watch(workspaceName, (next) => {
  name.value = next
})
const renamed = computed(() => name.value.trim() && name.value.trim() !== workspaceName.value)

const confirming = ref<'leave' | 'delete' | null>(null)
const confirmingShown = useHeldContent(confirming)
const confirmation = computed(() =>
  confirmingShown.value === 'delete'
    ? {
        heading: cloud.value.deleteWorkspaceHeading({ workspace: workspaceName.value }),
        description: cloud.value.deleteWorkspaceDescription,
        confirm: cloud.value.deleteWorkspace
      }
    : {
        heading: cloud.value.leaveWorkspaceHeading({ workspace: workspaceName.value }),
        description: cloud.value.leaveWorkspaceDescription,
        confirm: cloud.value.leaveWorkspace
      }
)

function confirm(): void {
  const pending = confirming.value
  confirming.value = null
  if (pending === 'leave') void leaveWorkspace()
  else if (pending === 'delete') void deleteWorkspace()
}

function rename(): void {
  if (renamed.value) void renameWorkspace(name.value.trim())
}
</script>

<template>
  <SettingsSection intro>
    <template #title>{{ t.general }}</template>
    <template #description>{{ t.generalDescription }}</template>
  </SettingsSection>

  <AppAlert v-if="membersFailure" tone="error" :heading="failureText(membersFailure) ?? ''" />

  <SettingsSection v-if="canManage">
    <template #title
      ><label :for="id">{{ cloud.workspaceName }}</label></template
    >
    <form :class="ui.inline()" novalidate @submit.prevent="rename">
      <AppInput
        :id="id"
        v-model="name"
        size="md"
        maxlength="100"
        :class="ui.grow()"
        :disabled="membersBusy"
        data-test-id="workspace-general-name"
      />
      <AppButton v-if="renamed" type="submit" variant="outline" size="md" :disabled="membersBusy">
        {{ cloud.renameWorkspace }}
      </AppButton>
    </form>
  </SettingsSection>

  <SettingsSection>
    <template #title>{{ cloud.dangerZone }}</template>
    <ul :class="ui.danger()">
      <li :class="ui.dangerRow()">
        <span :class="ui.person()">
          <span :class="ui.name()">{{ cloud.leaveWorkspace }}</span>
          <span :class="ui.note()">{{ cloud.leaveWorkspaceDescription }}</span>
        </span>
        <AppButton
          color="error"
          variant="outline"
          size="md"
          :disabled="membersBusy"
          @click="confirming = 'leave'"
        >
          {{ cloud.leaveWorkspaceShort }}
        </AppButton>
      </li>
      <li v-if="canManage" :class="ui.dangerRow()">
        <span :class="ui.person()">
          <span :class="ui.name()">{{ cloud.deleteWorkspace }}</span>
          <span :class="ui.note()">{{ cloud.deleteWorkspaceDescription }}</span>
        </span>
        <AppButton
          color="error"
          variant="outline"
          size="md"
          :disabled="membersBusy"
          @click="confirming = 'delete'"
        >
          {{ cloud.deleteWorkspaceShort }}
        </AppButton>
      </li>
    </ul>
  </SettingsSection>

  <AppConfirmationDialog
    :open="confirming !== null"
    tone="danger"
    :heading="confirmation.heading"
    :description="confirmation.description"
    :confirm-label="confirmation.confirm"
    :confirm-text="confirmingShown === 'delete' ? workspaceName : undefined"
    @update:open="(isOpen) => !isOpen && (confirming = null)"
    @confirm="confirm"
  />
</template>
