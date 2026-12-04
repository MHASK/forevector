<!--
  Forevector: making a workspace or a team, in the first run's frame: the steps down the left,
  each reached one open again, one page beside them. It ends on Home in what was made; Close at
  the title bar's end leaves it there, keeping what the steps so far made.
-->
<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'

import { useMessages } from '@open-pencil/vue/i18n'

import { cloudConnection } from '@/app/cloud/sessions/connection'
import { selectHomeScope, type HomeScope } from '@/app/cloud/teams/browser'
import { closeWorkspaceSetup } from '@/app/forevector/workspace-setup/state'
import type { WorkspaceSetupStep } from '@/app/forevector/workspace-setup/steps'
import { useWorkspaceSetup, type WorkspaceSetupStart } from '@/app/forevector/workspace-setup/use'
import { openHomeLocation } from '@/app/shell/menu/navigation'
import AppButton from '@/components/ui/button/AppButton.vue'

import OnboardingShell from '../onboarding/OnboardingShell.vue'
import SetupInvite from './SetupInvite.vue'
import SetupName from './SetupName.vue'
import SetupProject from './SetupProject.vue'
import { workspaceSetupUI } from './ui'

const { start } = defineProps<{ start: WorkspaceSetupStart }>()
const router = useRouter()
const t = useMessages('cloud/setup')
const common = useMessages('common')
const own = workspaceSetupUI()

function land(workspaceId: string, scope: HomeScope): void {
  selectHomeScope(workspaceId, scope)
  openHomeLocation(router, { kind: 'workspace', id: workspaceId })
}

const setup = useWorkspaceSetup(start, { land })

const workspaceName = computed(() => {
  if (start.kind !== 'team') return null
  const workspace = cloudConnection(start.serverId).workspaces.find(
    (entry) => entry.id === start.workspaceId
  )
  return workspace?.name ?? null
})

const labels = computed<Record<WorkspaceSetupStep, string>>(() => ({
  name: t.value.stepName,
  invite: t.value.stepInvite,
  project: t.value.stepProject
}))
const nav = computed(() => setup.steps.map((id) => ({ id, label: labels.value[id] })))
const current = computed(() => Math.max(0, setup.steps.indexOf(setup.step.value)))
const furthest = computed(() =>
  setup.steps.reduce(
    (furthest, step, index) =>
      setup.reached.value.has(step) ? Math.max(furthest, index) : furthest,
    current.value
  )
)

function openStep(index: number): void {
  const target = setup.steps[index]
  if (target) setup.open(target)
}

function close(): void {
  const workspace = setup.workspaceId.value
  const team = setup.teamId.value
  if (workspace) land(workspace, team ? { kind: 'team', id: team } : { kind: 'all' })
  closeWorkspaceSetup()
}
</script>

<template>
  <OnboardingShell
    :steps="nav"
    :current="current"
    :furthest="furthest"
    :page-key="setup.step.value"
    :label="setup.kind === 'workspace' ? t.newWorkspace : t.newTeam"
    @step="openStep"
  >
    <template #bar>
      <AppButton
        variant="ghost"
        size="sm"
        :class="own.close()"
        :disabled="setup.busy.value"
        data-test-id="workspace-setup-close"
        @click="close"
      >
        {{ common.close }}
      </AppButton>
    </template>
    <SetupName v-if="setup.step.value === 'name'" :setup="setup" :workspace-name="workspaceName" />
    <SetupInvite v-else-if="setup.step.value === 'invite'" :setup="setup" />
    <SetupProject v-else :setup="setup" />
  </OnboardingShell>
</template>
