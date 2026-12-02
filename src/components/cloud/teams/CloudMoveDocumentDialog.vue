<script setup lang="ts">
import { RadioGroupItem, RadioGroupRoot } from 'reka-ui'
import { computed, ref, watch } from 'vue'

import type { ProjectSummary, TeamSummary } from '@open-pencil/cloud/contract'
import { useMessages } from '@open-pencil/vue/i18n'

import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialogCancel from '@/components/ui/dialog/AppDialogCancel.vue'
import AppFormDialog from '@/components/ui/dialog/AppFormDialog.vue'

import { cloudTeams } from './ui'

/**
 * Forevector: filing a file under a project, or back among the workspace's drafts, laid out as
 * Figma's Move file (research/figma-sharing.md): a 480 dialog listing the places as 32px rows with
 * a 24px icon, the current one tagged, each team's projects under its name; Cancel and Move.
 */
const DRAFTS = 'drafts'

const {
  name = '',
  current = null,
  destinations = [],
  busy = false,
  loading = false,
  error = null
} = defineProps<{
  /** The file's name. */
  name?: string
  /** The project it is in, or null for a draft. */
  current?: string | null
  /** The projects it may move to, by team. */
  destinations?: { team: TeamSummary; projects: ProjectSummary[] }[]
  busy?: boolean
  loading?: boolean
  error?: string | null
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ move: [projectId: string | null] }>()

const ui = cloudTeams()
const t = useMessages('cloud/teams')
const chosen = ref<string>(DRAFTS)
watch(open, (isOpen) => {
  if (isOpen) chosen.value = current ?? DRAFTS
})
const groups = computed(() =>
  destinations
    .filter((entry) => entry.projects.length > 0)
    .map((entry) => ({ id: entry.team.id, label: entry.team.name, projects: entry.projects }))
)
const unchanged = computed(() => chosen.value === (current ?? DRAFTS))
</script>

<template>
  <AppFormDialog
    v-model:open="open"
    size="md"
    :heading="t.moveHeading({ name })"
    :error="error"
    @submit="emit('move', chosen === DRAFTS ? null : chosen)"
  >
    <RadioGroupRoot
      v-model="chosen"
      :aria-label="t.moveDestination"
      :disabled="busy || loading"
      :class="ui.moveList()"
    >
      <RadioGroupItem :value="DRAFTS" :class="ui.moveRow()">
        <span :class="ui.moveIcon()"><icon-lucide-file class="size-4" /></span>
        <span class="min-w-0 flex-1 truncate">{{ t.drafts }}</span>
        <span v-if="current === null" :class="ui.moveTag()">{{ t.moveCurrentLocation }}</span>
      </RadioGroupItem>
      <template v-for="group in groups" :key="group.id">
        <p :class="ui.moveGroup()">{{ group.label }}</p>
        <RadioGroupItem
          v-for="project in group.projects"
          :key="project.id"
          :value="project.id"
          :class="ui.moveRow()"
        >
          <span :class="ui.moveIcon()"><icon-lucide-folder class="size-4" /></span>
          <span class="min-w-0 flex-1 truncate">{{ project.name }}</span>
          <span v-if="current === project.id" :class="ui.moveTag()">{{
            t.moveCurrentLocation
          }}</span>
        </RadioGroupItem>
      </template>
    </RadioGroupRoot>
    <template #footer>
      <AppDialogCancel />
      <AppButton
        type="submit"
        color="primary"
        variant="solid"
        :loading="busy"
        :disabled="unchanged || loading"
      >
        {{ t.move }}
      </AppButton>
    </template>
  </AppFormDialog>
</template>
