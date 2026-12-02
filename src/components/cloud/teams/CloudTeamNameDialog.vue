<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { TeamVisibility } from '@open-pencil/cloud/contract'
import { useMessages } from '@open-pencil/vue/i18n'

import type { NameInput, NameSubject } from '@/app/cloud/teams/structure'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialogCancel from '@/components/ui/dialog/AppDialogCancel.vue'
import AppFormDialog from '@/components/ui/dialog/AppFormDialog.vue'
import AppFormField from '@/components/ui/input/AppFormField.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppTextarea from '@/components/ui/input/AppTextarea.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

import { cloudTeams } from './ui'

/**
 * Forevector: naming a new team or project, or changing one's name, description, and, for a team,
 * who can find it.
 */
const {
  subject,
  busy = false,
  error = null
} = defineProps<{
  subject: NameSubject | null
  busy?: boolean
  error?: string | null
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ submit: [input: NameInput] }>()

const ui = cloudTeams()
const t = useMessages('cloud/teams')
const name = ref('')
const description = ref('')
const visibility = ref<TeamVisibility>('open')

watch(open, (isOpen) => {
  if (!isOpen || !subject) return
  let current: { name: string; description: string | null } | null = null
  if (subject.kind === 'team') current = subject.team
  else if (subject.kind === 'project') current = subject.project
  name.value = current?.name ?? ''
  description.value = current?.description ?? ''
  visibility.value = subject.kind === 'team' ? subject.team.visibility : 'open'
})

const forTeam = computed(() => subject?.kind === 'new-team' || subject?.kind === 'team')
const creating = computed(() => subject?.kind === 'new-team' || subject?.kind === 'new-project')
const heading = computed(() => {
  if (subject?.kind === 'new-team') return t.value.newTeamHeading
  if (subject?.kind === 'team') return t.value.teamSettingsHeading
  if (subject?.kind === 'new-project') return t.value.newProjectHeading({ team: subject.team.name })
  return t.value.projectSettingsHeading
})
const visibilityOptions = computed(() => [
  { value: 'open' as const, label: t.value.visibilityOpen },
  { value: 'closed' as const, label: t.value.visibilityClosed },
  { value: 'secret' as const, label: t.value.visibilitySecret }
])
const visibilityHints = computed<Record<TeamVisibility, string>>(() => ({
  open: t.value.visibilityOpenDescription,
  closed: t.value.visibilityClosedDescription,
  secret: t.value.visibilitySecretDescription
}))
const trimmed = computed(() => name.value.trim())

function submit() {
  if (!trimmed.value) return
  emit('submit', {
    name: trimmed.value,
    description: description.value,
    visibility: visibility.value
  })
}
</script>

<template>
  <AppFormDialog v-model:open="open" :heading="heading" :error="error" @submit="submit">
    <div :class="ui.stack()">
      <AppFormField :label="t.nameLabel">
        <template #default="{ id }">
          <AppInput
            :id="id"
            v-model="name"
            autofocus
            maxlength="100"
            :disabled="busy"
            :placeholder="forTeam ? t.teamNamePlaceholder : t.projectNamePlaceholder"
          />
        </template>
      </AppFormField>
      <AppFormField :label="t.descriptionLabel">
        <template #default="{ id }">
          <AppTextarea :id="id" v-model="description" :rows="2" maxlength="500" :disabled="busy" />
        </template>
      </AppFormField>
      <AppFormField
        v-if="forTeam"
        :label="t.visibilityLabel"
        :label-for="false"
        :hint="visibilityHints[visibility]"
      >
        <AppSelect
          v-model="visibility"
          :label="t.visibilityLabel"
          :options="visibilityOptions"
          size="md"
          :disabled="busy"
        />
      </AppFormField>
    </div>
    <template #footer>
      <AppDialogCancel />
      <AppButton type="submit" color="primary" variant="solid" :loading="busy" :disabled="!trimmed">
        {{ creating ? t.create : t.save }}
      </AppButton>
    </template>
  </AppFormDialog>
</template>
