<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import {
  statusLetter,
  type ScreenRow,
  type ScreenStatus
} from '@/app/forevector/versions/review/screens'
import type { ReviewComparison } from '@/app/forevector/versions/review/source'
import AppCheckbox from '@/components/ui/toggle/AppCheckbox.vue'
import screensTheme from '@/theme/forevector/versions/review/screens'

import ScreenThumb from './ScreenThumb.vue'

/**
 * Forevector: one changed screen, Aura's `.ui-sidebar-item`: its after-thumbnail, its name (and,
 * when only affected, what reached it), its letter, and its Viewed tick.
 */
const { row, comparison, selected, viewed } = defineProps<{
  row: ScreenRow
  comparison: ReviewComparison | null
  selected: boolean
  viewed: boolean
}>()
const emit = defineEmits<{ open: []; 'update:viewed': [viewed: boolean] }>()

const t = useMessages('work/versions')
const theme = tv(screensTheme)
const styles = computed(() => theme({ selected, tone: row.status ?? 'none' }))

const statusLabels = computed<Record<ScreenStatus, string>>(() => ({
  added: t.value.reviewStatusAdded,
  modified: t.value.reviewStatusModified,
  deleted: t.value.reviewStatusDeleted
}))
</script>

<template>
  <div :class="styles.row()" :data-selected="selected || undefined">
    <button
      type="button"
      :class="styles.target()"
      :aria-current="selected ? 'true' : undefined"
      v-test-id="`review-screen-${row.id}`"
      @click="emit('open')"
    >
      <span :class="styles.thumb()">
        <ScreenThumb :comparison="comparison" :frame-id="row.id" />
      </span>
      <span :class="styles.text()">
        <span :class="styles.name()">{{ row.name }}</span>
        <span v-if="row.via.length" :class="styles.via()">
          {{ t.reviewVia({ names: row.via.join(', ') }) }}
        </span>
      </span>
      <span v-if="row.status" :class="styles.status()" :aria-label="statusLabels[row.status]">
        {{ statusLetter(row.status) }}
      </span>
    </button>
    <span :class="styles.viewed()" v-test-id="`review-viewed-${row.id}`">
      <AppCheckbox
        :model-value="viewed"
        :ariaLabel="t.reviewViewedScreen({ name: row.name })"
        @update:model-value="(next) => emit('update:viewed', next === true)"
      />
    </span>
  </div>
</template>
