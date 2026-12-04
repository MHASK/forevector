<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  gitVersionDialog,
  saveGitVersion,
  type GitVersionDraft
} from '@/app/forevector/git/version'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialogCancel from '@/components/ui/dialog/AppDialogCancel.vue'
import AppFormDialog from '@/components/ui/dialog/AppFormDialog.vue'
import AppFormField from '@/components/ui/input/AppFormField.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppTextarea from '@/components/ui/input/AppTextarea.vue'

const t = useMessages('work/git')
const title = ref('')
const description = ref('')
const busy = ref(false)
const failedFor = shallowRef<GitVersionDraft | null>(null)

const open = computed({
  get: () => gitVersionDialog.value !== null,
  set: (value) => {
    if (!value && !busy.value) gitVersionDialog.value = null
  }
})
const trimmed = computed(() => title.value.trim())

watch(gitVersionDialog, (draft, before) => {
  if (!draft || draft === before) return
  title.value = ''
  description.value = ''
  failedFor.value = null
})

async function submit() {
  const draft = gitVersionDialog.value
  if (!draft || !trimmed.value) return
  busy.value = true
  failedFor.value = null
  try {
    await saveGitVersion(trimmed.value, description.value.trim())
  } catch (error) {
    console.warn('[Git] Committing the version failed:', error)
    failedFor.value = draft
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <!-- Forevector: Save version… for a file in a git folder; the version is one commit. -->
  <AppFormDialog
    v-model:open="open"
    :heading="t.versionHeading"
    :error="failedFor !== null && failedFor === gitVersionDialog ? t.versionFailed : null"
    @submit="submit"
  >
    <AppFormField :label="t.versionTitle" label-hidden>
      <template #default="{ id }">
        <AppInput
          :id="id"
          v-model="title"
          autofocus
          :maxlength="200"
          :disabled="busy"
          :placeholder="t.versionTitle"
        />
      </template>
    </AppFormField>
    <AppFormField :label="t.versionDescription" label-hidden>
      <template #default="{ id }">
        <AppTextarea
          :id="id"
          v-model="description"
          :disabled="busy"
          :placeholder="t.versionDescription"
        />
      </template>
    </AppFormField>
    <template #footer>
      <AppDialogCancel />
      <AppButton type="submit" color="primary" variant="solid" :loading="busy" :disabled="!trimmed">
        {{ t.commit }}
      </AppButton>
    </template>
  </AppFormDialog>
</template>
