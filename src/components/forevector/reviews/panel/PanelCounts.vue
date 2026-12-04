<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import panelTheme from '@/theme/forevector/reviews/panel'

const {
  added = 0,
  changed = 0,
  removed = 0
} = defineProps<{ added?: number; changed?: number; removed?: number }>()

const t = useMessages('reviews/panel')
const ui = tv(panelTheme)()
const label = computed(() => t.value.countsLabel({ added, changed, removed }))
</script>

<template>
  <span v-if="added || changed || removed" :class="ui.counts()" role="img" :aria-label="label">
    <span v-if="added" :class="ui.add()" aria-hidden="true">+{{ added }}</span>
    <span v-if="changed" :class="ui.changed()" aria-hidden="true">~{{ changed }}</span>
    <span v-if="removed" :class="ui.removed()" aria-hidden="true">−{{ removed }}</span>
  </span>
</template>
