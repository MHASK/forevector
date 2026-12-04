<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useSelectionState } from '@open-pencil/vue/editor/selection-state'

import { useEditorStore } from '@/app/editor/active-store'
import { isTopLevelFrame } from '@/app/forevector/prototype/model'
import { prototypePanelTheme } from '@/theme/forevector/prototype/panel'

import PrototypeDevice from './PrototypeDevice.vue'
import PrototypeFlows from './PrototypeFlows.vue'
import PrototypeFlowStart from './PrototypeFlowStart.vue'
import PrototypeInteractions from './PrototypeInteractions.vue'
import PrototypeScroll from './PrototypeScroll.vue'

/**
 * Forevector: the right panel's Prototype tab, as Figma UI3 lays it out. With one layer
 * selected: a top-level frame's flow starting point, the layer's interactions, and its scroll
 * behavior. With several, their scroll behavior. With none, the page's flows and its prototype
 * settings.
 */
const store = useEditorStore()
const ui = tv(prototypePanelTheme)()
const { selectedNode: node, selectedCount } = useSelectionState()
const selected = computed(() => {
  void store.state.sceneVersion
  return [...store.state.selectedIds].flatMap((id) => {
    const found = store.graph.getNode(id)
    return found ? [found] : []
  })
})
const topLevel = computed(() => {
  void store.state.sceneVersion
  return !!node.value && isTopLevelFrame(store.graph, node.value)
})
</script>

<template>
  <div :class="ui.body()" data-test-id="prototype-panel">
    <template v-if="node">
      <PrototypeFlowStart v-if="topLevel" :node="node" />
      <PrototypeInteractions :node="node" />
      <PrototypeScroll :nodes="[node]" />
    </template>
    <PrototypeScroll v-else-if="selectedCount > 1" :nodes="selected" />
    <template v-else>
      <PrototypeFlows />
      <PrototypeDevice />
    </template>
  </div>
</template>
