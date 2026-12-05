<script setup lang="ts">
import { useMessages } from '@onnich/vue/i18n'

import { openSettingsDialog } from '@/app/settings/dialog'
import EmptyState from '@/components/forevector/character/EmptyState.vue'
import AppButton from '@/components/ui/button/AppButton.vue'

const ai = useMessages('ai')
</script>

<template>
  <!-- The empty state, saying what to connect and where. -->
  <EmptyState
    data-test-id="provider-setup"
    class="flex-1 justify-center"
    :heading="ai.connectModel"
    :detail="ai.connectModelHelp"
  >
    <AppButton
      color="primary"
      variant="solid"
      data-test-id="provider-setup-open-settings"
      @click="openSettingsDialog('ai')"
    >
      {{ ai.openProviderSettings }}
    </AppButton>
  </EmptyState>
</template>
