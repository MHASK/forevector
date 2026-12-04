<script setup lang="ts">
import { useMessages } from '@open-pencil/vue/i18n'

import { useSharingSettings } from '@/app/telemetry/settings'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import SettingsLink from '@/components/settings/layout/SettingsLink.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import AppSwitch from '@/components/ui/toggle/AppSwitch.vue'
import { PRIVACY_URL } from '@/constants'

const diagnostics = useMessages('diagnostics')
const { dailyPing, usageStats, unofficialBuild, disabledByEnvironment } = useSharingSettings()
</script>

<template>
  <SettingsSection data-test-id="settings-privacy-panel">
    <template #title>{{ diagnostics.sharingTitle }}</template>
    <template #description>{{ diagnostics.sharingDescription }}</template>
    <template v-if="PRIVACY_URL" #actions>
      <SettingsLink :href="PRIVACY_URL">{{ diagnostics.sharingDetails }}</SettingsLink>
    </template>
    <AppAlert v-if="unofficialBuild" :heading="diagnostics.sharingUnofficialBuild" />
    <AppAlert
      v-else-if="disabledByEnvironment"
      :heading="diagnostics.sharingDisabledByEnvironment"
    />
    <!-- Forevector: nothing is sent until our own server takes stats, so nothing asks yet. -->
    <SettingsGroup v-if="!unofficialBuild">
      <SettingsRow
        :label="diagnostics.sharingPing"
        :description="diagnostics.sharingPingDescription"
      >
        <AppSwitch v-model="dailyPing" :label="diagnostics.sharingPing" />
      </SettingsRow>
      <SettingsRow
        :label="diagnostics.sharingUsageStats"
        :description="diagnostics.sharingUsageStatsDescription"
      >
        <AppSwitch v-model="usageStats" :label="diagnostics.sharingUsageStats" />
      </SettingsRow>
    </SettingsGroup>
    <!-- Forevector: a help line under the rows, as Aura's (12px on 18px, 16px clear). -->
    <p class="mt-4 text-xs leading-4.5 text-muted">{{ diagnostics.sharingLocalData }}</p>
  </SettingsSection>
</template>
