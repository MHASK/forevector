<script setup lang="ts">
/**
 * Dev Mode with nothing selected: the layers marked Ready for dev in this file, page by page, each
 * with who approved it and when, or that it changed since. A click selects the layer and brings
 * it into view on its page.
 */
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'
import { vTestId } from '@open-pencil/vue/testing'

import { useEditorStore } from '@/app/editor/active-store'
import { focusNodesOnTheirPage } from '@/app/editor/selection/focus'
import { readyLayers, type ReadyLayer } from '@/app/forevector/handoff/record'
import { useDateFormat } from '@/app/i18n/date'
import PanelSection from '@/components/ui/panel/PanelSection.vue'

const store = useEditorStore()
const messages = useMessages('statuses')
const dates = useDateFormat()

const layers = useSceneComputed(() => readyLayers(store.graph))
const pageCount = useSceneComputed(() => store.graph.getPages().length)

function detail(layer: ReadyLayer): string {
  if (layer.changed) return messages.value.changedSinceReady
  return messages.value.approvedBy({
    name: layer.record.by.name || messages.value.someone,
    time: dates.relative(layer.record.at)
  })
}
</script>

<template>
  <PanelSection
    v-if="layers.length > 0"
    :label="messages.readyForDev"
    data-test-id="handoff-ready-list"
  >
    <ul class="flex flex-col">
      <li v-for="layer in layers" :key="layer.id">
        <button
          type="button"
          class="flex min-h-9 w-full cursor-default flex-col items-start justify-center rounded px-2 py-1 text-start hover:bg-hover"
          v-test-id="`handoff-ready-${layer.id}`"
          @click="focusNodesOnTheirPage(store, [layer.id])"
        >
          <span class="w-full truncate text-xs text-surface">
            {{ layer.name }}
            <span v-if="pageCount > 1" class="text-muted">· {{ layer.pageName }}</span>
          </span>
          <span
            class="w-full truncate text-2xs"
            :class="layer.changed ? 'text-warning' : 'text-muted'"
          >
            {{ detail(layer) }}
          </span>
        </button>
      </li>
    </ul>
  </PanelSection>
</template>
