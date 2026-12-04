<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { ScreenList, ScreenRow } from '@/app/forevector/versions/review/screens'
import { useReviewSession } from '@/app/forevector/versions/review/session'
import type { ReviewComparison } from '@/app/forevector/versions/review/source'
import { isViewed, useViewedMarks, withViewed } from '@/app/forevector/versions/viewed'
import AppSwitch from '@/components/ui/toggle/AppSwitch.vue'
import screensTheme from '@/theme/forevector/versions/review/screens'

import ScreenListRow from './ScreenListRow.vue'

/**
 * Forevector: the Review screen's left column, Changed screens (plans: `diff.md`, Simplified for
 * design), as Aura's sidebar: "Since my last review" under its title, the changed screens grouped
 * by page, then "Also affected", folded, for the screens changed only through shared pieces.
 * Viewed is this device's alone and lapses once a screen changes again.
 */
const { list, comparison, current } = defineProps<{
  list: ScreenList
  comparison: ReviewComparison | null
  /** The screen open in the centre. */
  current: string | null
}>()

const t = useMessages('work/versions')
const theme = tv(screensTheme)
const ui = theme()
const session = useReviewSession()

const marks = useViewedMarks(session.branch.value?.id ?? '')
const changedCount = computed(() =>
  list.groups.reduce((sum, group) => sum + group.screens.length, 0)
)

function viewed(row: ScreenRow): boolean {
  return isViewed(marks.value, row.id, row.viewKey)
}

function setViewed(row: ScreenRow, next: boolean): void {
  marks.value = withViewed(marks.value, row.id, next ? row.viewKey : null)
}

function open(row: ScreenRow): void {
  session.selected.value = row.id
  session.focusedPiece.value = null
}
</script>

<template>
  <nav :class="ui.column()" :aria-label="t.reviewScreens" data-test-id="review-screens">
    <div :class="ui.head()">
      <div :class="ui.headRow()">
        <h2 :class="ui.title()">{{ t.reviewScreens }}</h2>
        <span :class="ui.count()">{{ changedCount }}</span>
      </div>
      <label v-if="session.sinceRange.value" :class="ui.since()">
        {{ t.reviewSinceMyReview }}
        <AppSwitch
          v-model="session.sinceOn.value"
          :label="t.reviewSinceMyReview"
          data-test-id="review-since"
        />
      </label>
    </div>
    <div :class="ui.list()">
      <p v-if="list.rows.length === 0" :class="ui.empty()">{{ t.reviewNoChanges }}</p>
      <section v-for="group in list.groups" :key="group.pageId" :class="ui.group()">
        <h3 :class="ui.page()">{{ group.pageName }}</h3>
        <ScreenListRow
          v-for="row in group.screens"
          :key="row.id"
          :row="row"
          :comparison="comparison"
          :selected="row.id === current"
          :viewed="viewed(row)"
          @open="open(row)"
          @update:viewed="(next) => setViewed(row, next)"
        />
      </section>
      <section v-if="list.affected.length" :class="ui.group()">
        <button
          type="button"
          :class="ui.groupHead()"
          :aria-expanded="session.affectedOpen.value"
          data-test-id="review-affected"
          @click="session.affectedOpen.value = !session.affectedOpen.value"
        >
          <icon-lucide-chevron-down
            :class="theme({ collapsed: !session.affectedOpen.value }).chevron()"
            data-direction="physical"
          />
          <span :class="ui.groupName()">
            {{ t.reviewAlsoAffected(list.affected.length) }}
          </span>
        </button>
        <template v-if="session.affectedOpen.value">
          <ScreenListRow
            v-for="row in list.affected"
            :key="row.id"
            :row="row"
            :comparison="comparison"
            :selected="row.id === current"
            :viewed="viewed(row)"
            @open="open(row)"
            @update:viewed="(next) => setViewed(row, next)"
          />
        </template>
      </section>
    </div>
  </nav>
</template>
