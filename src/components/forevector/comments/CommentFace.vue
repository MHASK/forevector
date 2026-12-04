<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { Color } from '@open-pencil/scene-graph/primitives'

import { initials } from '@/app/presence/initials'
import AgentLogo from '@/components/forevector/ai/AgentLogo.vue'
import { personFill } from '@/components/presence/color'
import theme from '@/theme/forevector/comments/canvas'

const {
  name,
  color,
  agent = false,
  logo = null
} = defineProps<{
  name: string
  color: Color
  agent?: boolean
  logo?: string | null
}>()

const ui = tv(theme)()
const fill = computed(() => personFill(color))
</script>

<template>
  <!-- Forevector: a comment author's 24px face, without the ring a presence avatar carries: their
       initials on their colour, or the logo of the AI system an agent is. -->
  <span :class="ui.pinFace()" :style="{ background: fill }" aria-hidden="true">
    <AgentLogo v-if="agent" :logo="logo" />
    <template v-else>{{ initials(name) }}</template>
  </span>
</template>
