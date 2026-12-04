<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useEditorStore } from '@/app/editor/active-store'
import { flowsOn } from '@/app/forevector/prototype/model'
import { openPrototypePlayer } from '@/app/forevector/prototype/player/open'
import IconButton from '@/components/ui/button/IconButton.vue'
import PanelItemRow from '@/components/ui/panel/PanelItemRow.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'
import { prototypePanelTheme } from '@/theme/forevector/prototype/panel'

import { usePrototypeLabels } from './labels'

/**
 * Forevector: the page's flows with nothing selected, as Figma UI3 lists them: each by name,
 * selecting its first frame when pressed, with a button that presents it.
 */
const store = useEditorStore()
const { t } = usePrototypeLabels()
const ui = tv(prototypePanelTheme)()

const flows = computed(() => {
  void store.state.sceneVersion
  return flowsOn(store.graph, store.state.currentPageId).map((frame) => ({
    id: frame.id,
    name: frame.flowStartingPoint?.name ?? frame.name,
    description: frame.flowStartingPoint?.description ?? ''
  }))
})
</script>

<template>
  <PanelSection :label="t.flows" data-test-id="prototype-flows">
    <div v-if="flows.length > 0" :class="ui.list()">
      <PanelItemRow v-for="flow in flows" :key="flow.id" data-test-id="prototype-flow">
        <button type="button" :class="ui.row()" @click="store.select([flow.id])">
          <icon-lucide-play :class="ui.rowIcon()" aria-hidden="true" />
          <span :class="ui.rowTrigger()" class="truncate">{{ flow.name }}</span>
        </button>
        <template #rail>
          <IconButton :label="t.present" @click="openPrototypePlayer(store, flow.id)">
            <icon-lucide-monitor-play class="size-3.5" />
          </IconButton>
        </template>
      </PanelItemRow>
    </div>
    <p v-else :class="ui.note({ class: 'px-0' })">{{ t.noFlows }}</p>
  </PanelSection>
</template>
