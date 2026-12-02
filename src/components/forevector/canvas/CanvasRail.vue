<script setup lang="ts">
/**
 * The canvas's nav rail: the shared rail (RailNav) on the canvas's own layout. Home leaves for the
 * file browser; File, Brand, Checks, Agents and Settings each show their view in the one pane
 * beside it, and pressing the item already showing folds the pane away.
 */
import { useRouter } from 'vue-router'

import { chatOpen, leftOpen, leftView, pickLeftView } from '@/app/forevector/canvas/layout'
import { showHome } from '@/app/forevector/canvas/tabs'

import RailNav, { type RailView } from '../RailNav.vue'

const router = useRouter()

function pressed(view: RailView): boolean {
  return view === 'agents' ? chatOpen.value : leftOpen.value && leftView.value === view
}
</script>

<template>
  <RailNav
    :pressed="pressed"
    agent-keys="Meta+Period"
    @home="showHome(() => router.push('/'))"
    @pick="pickLeftView"
  />
</template>
