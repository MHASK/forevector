<script setup lang="ts">
/**
 * The canvas's nav rail: the shared rail (RailNav) on the canvas's own layout. Home leaves for the
 * file browser; File, Brand, Checks, Agents and Settings each show their view in the one pane
 * beside it, and pressing the item already showing folds the pane away. Agents carries a quiet
 * count of the agents' questions waiting in the chat while it is not open.
 */
import { computed } from 'vue'
import { useRouter } from 'vue-router'

import { useAgentAsks } from '@/app/forevector/asks/asks'
import { asksAt, inlineCalls } from '@/app/forevector/asks/placement'
import { chatOpen, leftOpen, leftView, pickLeftView } from '@/app/forevector/canvas/layout'
import { canvasAskFront, showHome } from '@/app/forevector/canvas/tabs'

import RailNav, { type RailView } from '../RailNav.vue'

const router = useRouter()

function pressed(view: RailView): boolean {
  return view === 'agents' ? chatOpen.value : leftOpen.value && leftView.value === view
}

// Agents' questions wait in the canvas's chat; while it is not open, Agents counts them, and
// pressing it opens the chat with their cards. Nothing opens it on its own.
const asks = useAgentAsks()
const agentAsks = computed(() =>
  chatOpen.value
    ? 0
    : asksAt('canvas', {
        asks: asks.value,
        front: canvasAskFront.value,
        inline: inlineCalls.value
      }).length
)
</script>

<template>
  <RailNav
    :pressed="pressed"
    :agent-asks="agentAsks"
    agent-keys="Meta+Period"
    @home="showHome(() => router.push('/'))"
    @pick="pickLeftView"
  />
</template>
