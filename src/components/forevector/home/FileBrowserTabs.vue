<script setup lang="ts">
import { useMessages } from '@open-pencil/vue/i18n'

import SegmentedControl from '@/components/ui/select/SegmentedControl.vue'

import { fileBrowser } from './ui'

/**
 * Forevector: the row above the files, as Figma's: the page's groupings as tabs, or a note on
 * where the files are, then filters, the page's own tools, and the grid or list toggle.
 */
const {
  tabs = [],
  active = null,
  note = null
} = defineProps<{
  tabs?: { id: string; label: string }[]
  active?: string | null
  /** Said in place of tabs, such as which bucket the files are in. */
  note?: string | null
}>()
const emit = defineEmits<{ select: [id: string] }>()
const view = defineModel<'grid' | 'list'>('view', { required: true })

const libraries = useMessages('panels/libraries')
const cloud = useMessages('cloud/editor')
const ui = fileBrowser()
</script>

<template>
  <div :class="ui.tabs()">
    <div v-if="tabs.length" :class="ui.tabList()">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        :class="ui.tab()"
        :data-active="tab.id === active"
        :aria-pressed="tab.id === active"
        @click="emit('select', tab.id)"
      >
        {{ tab.label }}
      </button>
    </div>
    <p v-else-if="note" :class="ui.note()">{{ note }}</p>
    <div :class="ui.tools()">
      <slot name="actions" />
      <SegmentedControl
        v-model="view"
        required
        :label="cloud.homeView"
        :ui="{ root: ui.toggle(), item: ui.toggleItem() }"
        :options="[
          { value: 'grid', label: libraries.gridView },
          { value: 'list', label: libraries.listView }
        ]"
      >
        <template #option="{ option }">
          <icon-lucide-layout-grid v-if="option.value === 'grid'" class="size-4" />
          <icon-lucide-list v-else class="size-4" />
        </template>
      </SegmentedControl>
    </div>
  </div>
</template>
