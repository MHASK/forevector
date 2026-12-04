<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useRemoveBackgroundSettings } from '@/app/forevector/images/background/settings'
import type { BackgroundProviderID } from '@/app/forevector/images/background/types'
import { useSettingsFormGuard } from '@/app/settings/navigation/use'
import SettingsPage from '@/components/settings/layout/SettingsPage.vue'
import SettingsSaveFeedback from '@/components/settings/layout/SettingsSaveFeedback.vue'
import ProviderSettingsField from '@/components/settings/provider/ProviderSettingsField.vue'
import ProviderSettingsKeyField from '@/components/settings/provider/ProviderSettingsKeyField.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

const emit = defineEmits<{ done: [] }>()
const editor = useRemoveBackgroundSettings()
const { key, providerID, onDevice, provider, keyStatus, error, dirty, busy, clearCredential } =
  editor
const common = useMessages('common')
const credentials = useMessages('credentials')
const media = useMessages('media')
const settings = useMessages('settings')
useSettingsFormGuard({
  dirty,
  busy,
  cancel: () => emit('done'),
  crumb: { parent: () => settings.value.integrations, title: () => media.value.removeBackground }
})
const options = computed<{ value: BackgroundProviderID; label: string }[]>(() => [
  ...(onDevice.value
    ? [{ value: 'device' as const, label: media.value.removeBackgroundThisMac }]
    : []),
  { value: 'fal', label: 'fal.ai' },
  { value: 'recraft', label: 'Recraft' }
])
const placeholder = computed(() =>
  keyStatus.value === 'configured'
    ? credentials.value.savedReplace
    : (provider.value?.keyPlaceholder ?? '')
)
async function save() {
  if (await editor.save()) emit('done')
}
</script>

<template>
  <!-- Forevector: Remove background's settings, laid out as the other image services': who
  removes backgrounds, then the service's key, which vectorization shares. -->
  <form
    class="flex min-h-0 min-w-0 flex-1 flex-col"
    :aria-busy="busy"
    data-test-id="settings-remove-background"
    @submit.prevent="save"
  >
    <SettingsPage>
      <div class="flex flex-col gap-5">
        <fieldset :disabled="busy" class="flex w-full min-w-0 flex-col gap-5">
          <ProviderSettingsField
            v-slot="{ control }"
            :label="media.removeBackgroundProvider"
            :hint="
              providerID === 'device'
                ? media.removeBackgroundThisMacHint
                : media.removeBackgroundSharedKey({ provider: provider?.name ?? '' })
            "
          >
            <AppSelect
              v-bind="control"
              v-model="providerID"
              :options="options"
              :label="media.removeBackgroundProvider"
              :disabled="busy"
            />
          </ProviderSettingsField>
          <ProviderSettingsKeyField
            v-if="providerID !== 'device'"
            v-model="key"
            :label="credentials.apiKey"
            :saved="keyStatus === 'configured'"
            :hint="
              keyStatus === 'configured'
                ? settings.savedCredentialHint
                : settings.optionalCredentialHint
            "
            kind="api"
            :placeholder="placeholder"
            :key-u-r-l="provider?.keyURL"
            :key-u-r-l-label="credentials.getAPIKey"
            @clear="clearCredential"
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
