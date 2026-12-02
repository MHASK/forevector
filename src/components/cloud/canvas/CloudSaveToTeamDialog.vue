<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  cloudCanvasDestinations,
  type CloudCanvasDestination
} from '@/app/cloud/canvas/destinations'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialogCancel from '@/components/ui/dialog/AppDialogCancel.vue'
import AppFormDialog from '@/components/ui/dialog/AppFormDialog.vue'
import AppFormField from '@/components/ui/input/AppFormField.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

import { cloudTeams } from '../teams/ui'

/**
 * Forevector: saves a canvas project to a team server, in a project of a team or a workspace's
 * drafts, chosen among the workspaces this app is signed in to.
 */
const {
  name = '',
  busy = false,
  error = null
} = defineProps<{
  /** The canvas's name, which the field starts with. */
  name?: string
  busy?: boolean
  error?: string | null
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{
  save: [target: { serverId: string; workspaceId: string; projectId: string | null; name: string }]
}>()

const ui = cloudTeams()
const t = useMessages('cloud/teams')
const common = useMessages('common')
const destinations = shallowRef<CloudCanvasDestination[]>([])
const loading = ref(false)
const chosen = ref('')
const title = ref('')

type Place = { serverId: string; workspaceId: string; projectId: string | null }
/** Each choice's place, by its value: the server, the workspace, and the project or drafts. */
const places = new Map<string, Place>()
function valueOf(destination: CloudCanvasDestination, projectId: string | null): string {
  const value = `${destination.serverId}/${destination.workspace.id}/${projectId ?? ''}`
  places.set(value, {
    serverId: destination.serverId,
    workspaceId: destination.workspace.id,
    projectId
  })
  return value
}

const groups = computed(() =>
  destinations.value.map((destination) => ({
    label:
      destinations.value.length > 1
        ? `${destination.workspace.name} (${destination.host})`
        : destination.workspace.name,
    options: [
      { value: valueOf(destination, null), label: t.value.drafts },
      ...destination.teams.flatMap((entry) =>
        entry.projects.map((project) => ({
          value: valueOf(destination, project.id),
          label: `${entry.team.name} / ${project.name}`
        }))
      )
    ]
  }))
)

watch(open, async (isOpen) => {
  if (!isOpen) return
  title.value = name
  loading.value = true
  try {
    destinations.value = await cloudCanvasDestinations()
  } finally {
    loading.value = false
  }
  const first = destinations.value[0]
  chosen.value = first ? valueOf(first, null) : ''
})

function submit() {
  const place = places.get(chosen.value)
  const trimmed = title.value.trim()
  if (!place || !trimmed) return
  emit('save', { ...place, name: trimmed })
}
</script>

<template>
  <AppFormDialog
    v-model:open="open"
    :heading="t.saveToTeamHeading"
    :description="t.saveToTeamDescription"
    :error="error"
    @submit="submit"
  >
    <div :class="ui.stack()">
      <AppFormField :label="t.nameLabel">
        <AppInput v-model="title" size="md" :disabled="busy" />
      </AppFormField>
      <AppFormField :label="t.moveDestination" :label-for="false">
        <AppSelect
          v-model="chosen"
          :label="t.moveDestination"
          :groups="groups"
          size="md"
          :disabled="busy || loading || groups.length === 0"
        />
      </AppFormField>
      <p v-if="!loading && destinations.length === 0" :class="ui.note()">
        {{ t.saveToTeamNoServer }}
      </p>
    </div>
    <template #footer>
      <AppDialogCancel />
      <AppButton
        type="submit"
        color="primary"
        variant="solid"
        :loading="busy"
        :disabled="loading || !chosen || !title.trim()"
      >
        {{ common.save }}
      </AppButton>
    </template>
  </AppFormDialog>
</template>
