<script setup lang="ts">
import { basename } from 'pathe'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { gitInitChoice, startRepositoryAndSave } from '@/app/forevector/git/open'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialogCancel from '@/components/ui/dialog/AppDialogCancel.vue'
import AppFormDialog from '@/components/ui/dialog/AppFormDialog.vue'
import { useHeldContent } from '@/components/ui/overlay/held'

const t = useMessages('work/git')
const busy = ref(false)
const shown = useHeldContent(gitInitChoice)

const open = computed({
  get: () => gitInitChoice.value !== null,
  set: (value) => {
    if (!value && !busy.value) gitInitChoice.value = null
  }
})
const folder = computed(() => (shown.value ? basename(shown.value.folder) : ''))

async function submit() {
  busy.value = true
  try {
    await startRepositoryAndSave()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <!-- Forevector: Save to a git folder picked a folder in no repository; asks before starting one. -->
  <AppFormDialog
    v-model:open="open"
    :heading="t.initHeading"
    :description="t.initDescription({ folder })"
    @submit="submit"
  >
    <template #footer>
      <AppDialogCancel />
      <AppButton type="submit" color="primary" variant="solid" :loading="busy">
        {{ t.initAction }}
      </AppButton>
    </template>
  </AppFormDialog>
</template>
