<script setup lang="ts">
import { computed, onMounted } from 'vue'

import { useMessages } from '@onnich/vue/i18n'

import {
  gpuSupport,
  probeGpuSupport,
  rendererPreference
} from '@/app/forevector/renderer/preference'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import { settingsSelectUI } from '@/theme/settings/controls'

const settings = useMessages('settings')

const gpuUnavailable = computed(() => gpuSupport.value === 'none')

const options = computed(() => [
  { value: 'auto' as const, label: settings.value.rendererAuto },
  { value: 'gpu' as const, label: settings.value.rendererGpu, disabled: gpuUnavailable.value },
  { value: 'classic' as const, label: settings.value.rendererClassic }
])

onMounted(() => {
  void probeGpuSupport()
})
</script>

<template>
  <SettingsGroup>
    <SettingsRow
      as="label"
      :label="settings.renderer"
      :description="gpuUnavailable ? settings.rendererGpuUnavailable : settings.rendererDescription"
      :modified="rendererPreference !== 'auto'"
      @reset="rendererPreference = 'auto'"
    >
      <AppSelect
        v-model="rendererPreference"
        :label="settings.renderer"
        :options="options"
        :ui="settingsSelectUI"
        data-test-id="settings-renderer"
      />
    </SettingsRow>
  </SettingsGroup>
</template>
