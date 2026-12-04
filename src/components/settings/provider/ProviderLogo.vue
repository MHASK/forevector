<script setup lang="ts">
import { computed } from 'vue'
import IconBot from '~icons/lucide/bot'
import IconServer from '~icons/lucide/server'

import { providerMark } from '@/app/forevector/ai/agent-logo'
import { AI_LOGO_ICONS } from '@/components/forevector/ai/logo-icons'

/** A provider, agent, or server preset such as `ollama`. */
const { provider } = defineProps<{ provider: string }>()

const logo = computed(() => {
  const mark = providerMark(provider)
  if (mark === 'agent') return IconBot
  if (mark === 'server') return IconServer
  return AI_LOGO_ICONS[mark]
})
</script>

<template>
  <!-- Forevector: the logo comes from the table agents' presence shares (`forevector/ai/agent-logo.ts`). -->
  <component :is="logo" class="size-4 shrink-0" aria-hidden="true" data-slot="provider-logo" />
</template>
