<script setup lang="ts">
/**
 * The Checks view's left pane: all issues, then one row per kind with how many there are.
 */
import { computed, type Component } from 'vue'
import IconComponent from '~icons/lucide/component'
import IconList from '~icons/lucide/list'
import IconPalette from '~icons/lucide/palette'
import IconType from '~icons/lucide/type'

import { findings } from '@/app/forevector/canvas/brand/system'
import { checkFilter, type CheckFilter } from '@/app/forevector/canvas/checks'
import { fvMessages } from '@/app/forevector/messages'

import CanvasSidePane from '../CanvasSidePane.vue'
import { NAV_ROW, navTint } from '../system/ui'

const { maxWidth } = defineProps<{ maxWidth: number }>()
const t = fvMessages.checksView

const ROWS: { filter: CheckFilter; label: string; icon: Component }[] = [
  { filter: 'all', label: t.all, icon: IconList },
  { filter: 'color', label: t.kinds.color, icon: IconPalette },
  { filter: 'type', label: t.kinds.type, icon: IconType },
  { filter: 'component', label: t.kinds.component, icon: IconComponent }
]

const counts = computed(() => {
  const found = new Map<CheckFilter, number>([['all', findings.value.length]])
  for (const finding of findings.value) found.set(finding.kind, (found.get(finding.kind) ?? 0) + 1)
  return found
})
</script>

<template>
  <CanvasSidePane :heading="t.title" :max-width="maxWidth">
    <button
      v-for="entry in ROWS"
      :key="entry.filter"
      type="button"
      :class="[NAV_ROW, navTint(checkFilter === entry.filter)]"
      :aria-current="checkFilter === entry.filter ? 'page' : undefined"
      @click="checkFilter = entry.filter"
    >
      <component :is="entry.icon" class="size-3.5 shrink-0 text-white/55" aria-hidden="true" />
      <span class="flex-1 truncate">{{ entry.label }}</span>
      <span class="font-normal text-white/45 tabular-nums">{{
        counts.get(entry.filter) ?? 0
      }}</span>
    </button>
  </CanvasSidePane>
</template>
