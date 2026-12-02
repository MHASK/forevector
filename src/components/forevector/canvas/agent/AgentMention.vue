<script setup lang="ts">
/**
 * An artboard an agent's answer names, as a chip that selects it on the canvas and brings it
 * into view. The answer's Markdown makes it of the artboard's file name (`mentions.ts`).
 */
import { computed, nextTick } from 'vue'

import { boardSpec, select, zoomToSelection } from '@/app/forevector/canvas/state'

import { AGENT_CHIP } from './agent-ui'

const { board } = defineProps<{ board: string }>()

const title = computed(() => boardSpec(board)?.title ?? board)

async function show() {
  select(board)
  await nextTick()
  zoomToSelection()
}
</script>

<template>
  <button type="button" :class="[AGENT_CHIP, 'cursor-pointer hover:brightness-125']" @click="show">
    <icon-lucide-hash class="size-3 shrink-0" aria-hidden="true" />
    <span class="truncate">{{ title }}</span>
  </button>
</template>
