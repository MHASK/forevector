<script setup lang="ts">
import { useMessages } from '@open-pencil/vue/i18n'

import { openSettingsDialog } from '@/app/settings/dialog'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'

/**
 * Forevector: says live sharing has nowhere to meet, since no team server, signaling server of
 * the person's own, or opt-in to public servers is set up, and opens the settings that fix it.
 */
const messages = useMessages('collaboration')
</script>

<template>
  <AppAlert
    tone="warning"
    :heading="messages.liveSharingNotSetUpTitle"
    :description="messages.liveSharingNotSetUpDescription"
    data-test-id="live-sharing-not-set-up"
  >
    <template #actions>
      <AppButton
        color="neutral"
        variant="outline"
        data-test-id="live-sharing-open-settings"
        @click="openSettingsDialog('general')"
      >
        {{ messages.liveSharingSettings }}
      </AppButton>
    </template>
  </AppAlert>
</template>
