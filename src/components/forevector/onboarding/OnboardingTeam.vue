<script setup lang="ts">
import { computed, shallowRef, useId } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import type { HomeCloudWorkspace } from '@/app/cloud/home'
import type { OnboardingTeam } from '@/app/forevector/onboarding/team'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppInput from '@/components/ui/input/AppInput.vue'

import OnboardingHeader from './OnboardingHeader.vue'
import OnboardingRow from './OnboardingRow.vue'
import { onboarding } from './ui'

/**
 * Forevector: the team step. The person's teams, each with their part in it and how many people
 * are in it; choosing one opens Home on it. Under them, a name and Create make a new one.
 */
const { team } = defineProps<{ team: OnboardingTeam }>()
const emit = defineEmits<{ chosen: []; skip: [] }>()
const files = useMessages('files')
const cloud = useMessages('cloud/editor')
const ui = onboarding()
const id = useId()
const name = shallowRef('')

const description = computed(() => {
  const email = team.account.value?.email
  return email ? files.value.onboardingTeamSignedInAs({ email }) : undefined
})

function role(workspace: HomeCloudWorkspace): string {
  if (workspace.owner) return files.value.onboardingRoleOwner
  if (workspace.role === 'admin') return cloud.value.roleAdmin
  if (workspace.role === 'editor') return cloud.value.roleEditor
  return cloud.value.roleViewer
}

function note(workspace: HomeCloudWorkspace): string {
  const people = team.people.value.get(workspace.id)
  return people ? `${role(workspace)} · ${files.value.onboardingPeople(people)}` : role(workspace)
}

function choose(workspaceId: string): void {
  team.choose(workspaceId)
  emit('chosen')
}

async function create(): Promise<void> {
  if (await team.create(name.value)) emit('chosen')
}
</script>

<template>
  <OnboardingHeader :title="files.onboardingTeamTitle" :description="description" />

  <div v-if="team.teams.value.length" :class="ui.rows()">
    <OnboardingRow
      v-for="workspace in team.teams.value"
      :key="workspace.id"
      :label="workspace.name"
      v-test-id="`onboarding-team-${workspace.id}`"
      @click="choose(workspace.id)"
    >
      <template #icon>
        <span :class="ui.avatar()">{{ workspace.name.slice(0, 1) }}</span>
      </template>
      <template #note>{{ note(workspace) }}</template>
    </OnboardingRow>
  </div>

  <form :class="ui.section()" data-test-id="onboarding-team-create" @submit.prevent="create">
    <div :class="ui.sectionHead()">
      <label :for="id" :class="ui.small()">
        {{ team.teams.value.length ? files.onboardingCreateTeamOr : files.onboardingCreateTeam }}
      </label>
    </div>
    <div :class="ui.inlineWide()">
      <AppInput
        :id="id"
        v-model="name"
        size="md"
        :class="ui.grow()"
        :placeholder="files.onboardingTeamName"
        :state="team.failed.value ? 'invalid' : 'idle'"
        data-test-id="onboarding-team-name"
      />
      <AppButton
        type="submit"
        variant="outline"
        size="md"
        :loading="team.creating.value"
        :disabled="!name.trim()"
        data-test-id="onboarding-team-create-submit"
      >
        {{ files.onboardingCreate }}
      </AppButton>
    </div>
    <small v-if="team.failed.value" :class="ui.small()" role="alert">
      {{ files.onboardingCreateTeamFailed }}
    </small>
  </form>

  <div :class="ui.inline()">
    <AppButton
      variant="outline"
      size="md"
      data-test-id="onboarding-skip-team"
      @click="emit('skip')"
    >
      {{ files.onboardingSkipForNow }}
    </AppButton>
  </div>
</template>
