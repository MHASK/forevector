<script setup lang="ts">
import { useMessages } from '@open-pencil/vue/i18n'

import { openAISettings } from '@/app/forevector/ai/settings'
import AppButton from '@/components/ui/button/AppButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'

/**
 * Forevector: what the model picker shows when there is nothing to pick (Aura's
 * `chat/model/SetUpAgentButton.tsx`): no agent signed in and no key added. A picker with no rows
 * reads as broken, so the composer says what is missing and opens the page that fixes it.
 */
const { disabled = false } = defineProps<{ disabled?: boolean }>()
const t = useMessages('ai/connect')
</script>

<template>
  <Tip :label="t.setUpAgentHint">
    <AppButton
      type="button"
      variant="outline"
      size="sm"
      :disabled="disabled"
      data-test-id="composer-set-up-agent"
      @click="openAISettings()"
    >
      <icon-lucide-settings class="size-3" aria-hidden="true" />
      {{ t.setUpAgent }}
    </AppButton>
  </Tip>
</template>
