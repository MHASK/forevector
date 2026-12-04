<script setup lang="ts">
import { computed } from 'vue'
import IconBot from '~icons/lucide/bot'

import { isAILogo } from '@/app/forevector/ai/agent-logo'

import { AI_LOGO_ICONS } from './logo-icons'

/** Forevector: the logo of the AI system an agent is, or the app's agent mark for one not known. */
const { logo } = defineProps<{ logo?: string | null }>()

const known = computed(() => (isAILogo(logo) ? logo : null))
const icon = computed(() => (known.value ? AI_LOGO_ICONS[known.value] : IconBot))
</script>

<template>
  <component :is="icon" aria-hidden="true" data-slot="agent-logo" :data-logo="known ?? 'agent'" />
</template>
