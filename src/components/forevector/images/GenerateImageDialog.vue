<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { useImageGenerationDialog } from '@/app/forevector/images/generate/use'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialog from '@/components/ui/dialog/AppDialog.vue'
import AppFormField from '@/components/ui/input/AppFormField.vue'
import AppTextarea from '@/components/ui/input/AppTextarea.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

const store = useEditorStore()
const media = useMessages('media')
const common = useMessages('common')
const {
  open,
  busy,
  prompt,
  aspect,
  providerID,
  provider,
  providerOptions,
  aspectGroups,
  keyMissing,
  followsBrand,
  target,
  chooseProvider,
  generate
} = useImageGenerationDialog(store)

const description = computed(() =>
  target.value
    ? media.value.imageGenerationFillsLayer({ layer: target.value.name })
    : media.value.imageGenerationNewLayer
)
const serviceHint = computed(() => {
  if (!keyMissing.value) return undefined
  const name = provider.value.name
  return provider.value.keySource === 'models'
    ? media.value.imageGenerationModelKeyMissing({ provider: name })
    : media.value.imageGenerationServiceKeyMissing({ provider: name })
})
const service = computed({
  get: () => providerID.value,
  set: chooseProvider
})
</script>

<template>
  <AppDialog
    v-model:open="open"
    size="sm"
    :heading="media.imageGenerationTitle"
    :description="description"
    data-test-id="generate-image-dialog"
  >
    <form
      id="generate-image-form"
      class="flex flex-col gap-4"
      :aria-busy="busy"
      @submit.prevent="generate"
    >
      <fieldset :disabled="busy" class="flex min-w-0 flex-col gap-4">
        <AppFormField
          v-slot="{ id, describedBy }"
          :label="media.imageGenerationPrompt"
          :hint="followsBrand ? media.imageGenerationFollowsBrand : undefined"
        >
          <AppTextarea
            :id="id"
            v-model="prompt"
            :rows="4"
            :disabled="busy"
            :aria-describedby="describedBy"
            :placeholder="media.imageGenerationPromptPlaceholder"
            data-test-id="generate-image-prompt"
            @keydown.enter.meta.prevent="generate"
            @keydown.enter.ctrl.prevent="generate"
          />
        </AppFormField>
        <div class="grid grid-cols-2 gap-3">
          <AppFormField
            v-slot="{ describedBy }"
            :label="media.imageGenerationService"
            :label-for="false"
            :hint="serviceHint"
          >
            <AppSelect
              v-model="service"
              :options="providerOptions"
              :label="media.imageGenerationService"
              :disabled="busy"
              :aria-describedby="describedBy"
              data-test-id="generate-image-service"
            />
          </AppFormField>
          <AppFormField :label="media.imageGenerationAspect" :label-for="false">
            <AppSelect
              v-model="aspect"
              :groups="aspectGroups"
              :label="media.imageGenerationAspect"
              :disabled="busy"
              data-test-id="generate-image-aspect"
            />
          </AppFormField>
        </div>
      </fieldset>
    </form>
    <template #footer>
      <AppButton data-test-id="generate-image-cancel" @click="open = false">{{
        common.cancel
      }}</AppButton>
      <AppButton
        type="submit"
        form="generate-image-form"
        color="primary"
        variant="solid"
        :loading="busy"
        :disabled="!prompt.trim()"
        data-test-id="generate-image-submit"
        >{{ busy ? media.imageGenerationWorking : media.imageGenerationGenerate }}</AppButton
      >
    </template>
  </AppDialog>
</template>
