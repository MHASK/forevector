<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { IMAGE_PROVIDER_DEFINITIONS } from '@/app/forevector/images/generate/providers'
import { useImageGenerationSettings } from '@/app/forevector/images/generate/settings'
import { GOOGLE_IMAGE_MODELS } from '@/app/forevector/images/generate/types'
import { openSettingsDialog } from '@/app/settings/dialog'
import { useSettingsFormGuard } from '@/app/settings/navigation/use'
import SettingsPage from '@/components/settings/layout/SettingsPage.vue'
import SettingsSaveFeedback from '@/components/settings/layout/SettingsSaveFeedback.vue'
import ProviderSettingsField from '@/components/settings/provider/ProviderSettingsField.vue'
import ProviderSettingsKeyField from '@/components/settings/provider/ProviderSettingsKeyField.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

const emit = defineEmits<{ done: [] }>()
const page = useImageGenerationSettings()
const {
  providerID,
  provider,
  googleModel,
  usesModelKey,
  draft,
  keyStatus,
  keyPlaceholder,
  error,
  dirty,
  busy,
  forgetKey
} = page
const common = useMessages('common')
const credentials = useMessages('credentials')
const media = useMessages('media')
const settings = useMessages('settings')
useSettingsFormGuard({
  dirty,
  busy,
  cancel: () => emit('done'),
  crumb: { parent: () => settings.value.integrations, title: () => media.value.imageGeneration }
})
const options = IMAGE_PROVIDER_DEFINITIONS.map(({ id, name }) => ({ value: id, label: name }))
const googleModelOptions = GOOGLE_IMAGE_MODELS.map(({ id, name }) => ({ value: id, label: name }))
const paidKeyNote = computed(() =>
  GOOGLE_IMAGE_MODELS.filter((model) => model.paidKey)
    .map((model) => media.value.imageGenerationNeedsPaidKey({ model: model.name }))
    .join(' ')
)
async function save() {
  if (await page.save()) emit('done')
}
</script>

<template>
  <!-- Forevector: Image generation's settings: the service, Google's model, then the key. OpenAI
  and Google use the key their Models connection holds; Recraft and fal.ai share vectorization's
  key. -->
  <form
    class="flex min-h-0 min-w-0 flex-1 flex-col"
    :aria-busy="busy"
    data-test-id="settings-image-generation"
    @submit.prevent="save"
  >
    <SettingsPage>
      <div class="flex flex-col gap-5">
        <fieldset :disabled="busy" class="flex w-full min-w-0 flex-col gap-5">
          <ProviderSettingsField
            v-slot="{ control }"
            :label="media.imageGenerationProvider"
            :hint="
              usesModelKey
                ? keyStatus === 'configured'
                  ? media.imageGenerationModelKey({ provider: provider.name })
                  : media.imageGenerationModelKeyMissing({ provider: provider.name })
                : media.imageGenerationSharedKey
            "
          >
            <AppSelect
              v-bind="control"
              v-model="providerID"
              :options="options"
              :label="media.imageGenerationProvider"
              :disabled="busy"
            />
          </ProviderSettingsField>
          <ProviderSettingsField
            v-if="providerID === 'google'"
            v-slot="{ control }"
            :label="media.imageGenerationModel"
            :hint="paidKeyNote"
          >
            <AppSelect
              v-bind="control"
              v-model="googleModel"
              :options="googleModelOptions"
              :label="media.imageGenerationModel"
              :disabled="busy"
              data-test-id="settings-image-generation-google-model"
            />
          </ProviderSettingsField>
          <div v-if="usesModelKey">
            <AppButton
              data-test-id="settings-image-generation-models"
              @click="openSettingsDialog('ai')"
              >{{ media.imageGenerationOpenModels }}</AppButton
            >
          </div>
          <ProviderSettingsKeyField
            v-else
            v-model="draft"
            :label="credentials.apiKey"
            :saved="keyStatus === 'configured'"
            :hint="
              keyStatus === 'configured'
                ? settings.savedCredentialHint
                : settings.optionalCredentialHint
            "
            kind="api"
            :placeholder="keyStatus === 'configured' ? credentials.savedReplace : keyPlaceholder"
            :key-u-r-l="provider.keyURL"
            :key-u-r-l-label="credentials.getAPIKey"
            @clear="forgetKey"
          />
        </fieldset>
        <SettingsSaveFeedback :error="error" />
      </div>
      <template #footer>
        <AppButton :disabled="busy" @click="emit('done')">{{ common.cancel }}</AppButton>
        <AppButton type="submit" color="primary" variant="solid" :loading="busy">{{
          common.save
        }}</AppButton>
      </template>
    </SettingsPage>
  </form>
</template>
