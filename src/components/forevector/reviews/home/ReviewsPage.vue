<script setup lang="ts">
import { useNow } from '@vueuse/core'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, ref, useTemplateRef } from 'vue'

import { MINUTE_MS } from '@open-pencil/std/timing'
import { useLocale, useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { useCollabIdentity } from '@/app/collab/identity'
import { reviewGroups, reviewMatches, type ReviewGroupId } from '@/app/forevector/reviews/home'
import { openReviewThread, showOpenReviewFile } from '@/app/forevector/reviews/open'
import { reviewerLabel } from '@/app/forevector/reviews/people'
import type { ReviewSummary } from '@/app/forevector/reviews/space'
import { monogram } from '@/app/forevector/work/monogram'
import { useWorkStore } from '@/app/forevector/work/use'
import { memberColor, rowFocusTarget, toggled } from '@/app/home/files/model'
import { ageLabel } from '@/app/home/files/time'
import type { HomeFiles, HomeListRow } from '@/app/home/files/use'
import { toast } from '@/app/shell/ui'
import AgentLogo from '@/components/forevector/ai/AgentLogo.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menu, useMenuUI } from '@/components/ui/menu/menu'
import reviewsTheme from '@/theme/forevector/reviews/home'
import listTheme from '@/theme/forevector/work/list'

const { files } = defineProps<{ files: HomeFiles }>()
defineSlots<{ 'toolbar-end'(): unknown }>()

const t = useMessages('reviews/home')
const home = useMessages('work/home')
const fileMessages = useMessages('files')
const { locale } = useLocale()
const list = tv(listTheme)()
const ui = tv(reviewsTheme)()
const menuUI = useMenuUI()
const checkItem = menu().item({ class: list.checkItem() })
const pickItem = menu().item({ justify: 'start', class: [list.checkItem(), 'gap-2'] })
const work = useWorkStore()
const me = useCollabIdentity().name
const now = useNow({ interval: MINUTE_MS })

const query = ref('')
const projects = ref<string[]>([])

const rowsByKey = computed(() => {
  const byKey = new Map<string, HomeListRow>()
  for (const row of files.rows.value) if (row.ref) byKey.set(row.ref.key, row)
  return byKey
})
const fileName = (review: ReviewSummary) =>
  rowsByKey.value.get(review.fileKey)?.name ?? review.fileName ?? ''
const projectOf = (review: ReviewSummary) => rowsByKey.value.get(review.fileKey)?.project

const summaries = computed(() => [...(work.snapshot.value.reviews?.values() ?? [])])
const listed = computed(() => reviewGroups(summaries.value, me.value))
const reviewProjects = computed(() => {
  const found = new Map<string, { id: string; name: string }>()
  for (const group of listed.value) {
    for (const review of group.reviews) {
      const project = projectOf(review)
      if (project) found.set(project.id, project)
    }
  }
  return [...found.values()]
})
const groups = computed(() =>
  reviewGroups(
    summaries.value.filter((review) => {
      if (!reviewMatches(review, query.value, fileName(review))) return false
      if (projects.value.length === 0) return true
      const project = projectOf(review)
      return project ? projects.value.includes(project.id) : false
    }),
    me.value
  )
)
const headings = computed<Record<ReviewGroupId, string>>(() => ({
  waiting: t.value.waitingForYou,
  asked: t.value.youAsked,
  reopened: t.value.reopened
}))

const memberNamed = (name: string) =>
  files.members.value.find((member) => member.name === name) ?? null
function requesterOf(review: ReviewSummary) {
  const { requester } = review
  const person = requester.kind === 'agent' ? (requester.owner ?? requester.name) : requester.name
  const member = memberNamed(person)
  const mine = requester.kind === 'person' && requester.name === me.value
  return {
    name: mine ? t.value.you : reviewerLabel(requester),
    agent: requester.kind === 'agent',
    logo: requester.logo ?? null,
    color: member?.color ?? memberColor(`person:${person}`),
    image: requester.kind === 'person' ? (member?.image ?? null) : null,
    initials: monogram(person)
  }
}
const age = (review: ReviewSummary) =>
  ageLabel(review.updatedAt, now.value.getTime(), locale.value, {
    justNow: fileMessages.value.justNow
  })

async function open(review: ReviewSummary) {
  if (showOpenReviewFile(review.fileKey)) {
    await openReviewThread(review.threadId)
    return
  }
  const row = rowsByKey.value.get(review.fileKey)
  if (!row) {
    toast.error(t.value.fileNotHere({ name: fileName(review) || review.title }))
    return
  }
  await files.open(row)
  await openReviewThread(review.threadId)
}

const listEl = useTemplateRef<HTMLElement>('listEl')
function clearFilters() {
  query.value = ''
  projects.value = []
}

function walk(event: KeyboardEvent) {
  const items = [...(listEl.value?.querySelectorAll<HTMLElement>('[data-review-row]') ?? [])]
  const index =
    document.activeElement instanceof HTMLElement ? items.indexOf(document.activeElement) : -1
  const target = rowFocusTarget(event.key, index, items.length)
  if (target === null) return
  event.preventDefault()
  items[target]?.focus()
}
</script>

<template>
  <section :class="list.root()" :aria-label="t.reviews" data-test-id="home-reviews">
    <div :class="list.toolbar()">
      <label :class="list.search()">
        <icon-lucide-search :class="list.searchIcon()" aria-hidden="true" />
        <input
          v-model="query"
          :class="list.searchInput()"
          :aria-label="t.searchReviews"
          :placeholder="home.search"
          data-test-id="home-reviews-search"
        />
      </label>
      <div :class="list.space()" />
      <AppDropdownMenuRoot v-if="reviewProjects.length" :modal="false">
        <DropdownMenuTrigger as-child>
          <AppButton
            variant="ghost"
            size="sm"
            :class="ui.filter()"
            :aria-label="home.filterProject"
            data-test-id="home-reviews-projects"
          >
            <icon-lucide-folder :class="ui.filterIcon()" />
            <icon-lucide-chevron-down :class="ui.filterChevron()" />
          </AppButton>
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent
            align="end"
            :side-offset="4"
            :class="[menuUI.content, list.menuWide()]"
          >
            <DropdownMenuCheckboxItem
              :model-value="projects.length === 0"
              :class="checkItem"
              @update:model-value="projects = []"
            >
              <span :class="list.checkMark()">
                <DropdownMenuItemIndicator
                  ><icon-lucide-check :class="list.checkIcon()"
                /></DropdownMenuItemIndicator>
              </span>
              {{ home.allProjects }}
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              v-for="project in reviewProjects"
              :key="project.id"
              :model-value="projects.includes(project.id)"
              :class="pickItem"
              @select.prevent
              @update:model-value="projects = toggled(projects, project.id)"
            >
              <span :class="list.checkMark()">
                <DropdownMenuItemIndicator
                  ><icon-lucide-check :class="list.checkIcon()"
                /></DropdownMenuItemIndicator>
              </span>
              <icon-lucide-folder :class="list.projectIcon()" />
              <span :class="list.projectName()">{{ project.name }}</span>
            </DropdownMenuCheckboxItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </AppDropdownMenuRoot>
      <slot name="toolbar-end" />
    </div>
    <div :class="list.scroll()">
      <div ref="listEl" :class="list.list()" @keydown="walk">
        <section
          v-for="group in groups"
          :key="group.id"
          :aria-label="headings[group.id]"
          v-test-id="`home-reviews-${group.id}`"
        >
          <h2 :class="ui.heading()">{{ headings[group.id] }}</h2>
          <ul :class="ui.group()">
            <li v-for="review in group.reviews" :key="`${review.fileKey}:${review.threadId}`">
              <button
                type="button"
                :class="list.row()"
                data-review-row
                v-test-id="`home-review-${review.number}`"
                @click="open(review)"
              >
                <span :class="ui.thumb()" aria-hidden="true">
                  <span
                    v-for="frame in Math.min(review.frames, 3)"
                    :key="frame"
                    :class="ui.sheet()"
                  >
                    <span :class="ui.sheetTitle()" />
                    <span :class="ui.sheetField()" />
                    <span :class="ui.sheetButton()" />
                  </span>
                </span>
                <span :class="list.rowTitle()">{{ review.title }}</span>
                <span :class="ui.column()">
                  <icon-lucide-file :class="ui.fileIcon()" aria-hidden="true" />
                  <span :class="ui.columnText()">{{ fileName(review) }}</span>
                </span>
                <span :class="ui.column()">
                  <span
                    :class="list.owner({ color: requesterOf(review).color })"
                    aria-hidden="true"
                  >
                    <AgentLogo
                      v-if="requesterOf(review).agent"
                      :logo="requesterOf(review).logo"
                      :class="ui.logo()"
                    />
                    <img
                      v-else-if="requesterOf(review).image"
                      :src="requesterOf(review).image ?? undefined"
                      alt=""
                      draggable="false"
                      :class="list.faceImage()"
                    />
                    <template v-else>{{ requesterOf(review).initials }}</template>
                  </span>
                  <span :class="ui.columnText()">{{ requesterOf(review).name }}</span>
                </span>
                <time :datetime="new Date(review.updatedAt).toISOString()" :class="ui.time()">{{
                  age(review)
                }}</time>
              </button>
            </li>
          </ul>
        </section>
        <div v-if="!groups.length" :class="list.empty()" data-test-id="home-reviews-empty">
          <template v-if="listed.length">
            <p :class="list.emptyText()">{{ t.noMatchingReviews }}</p>
            <AppButton variant="outline" size="sm" @click="clearFilters">
              {{ home.clearFilters }}
            </AppButton>
          </template>
          <p v-else :class="list.emptyText()">{{ t.noReviews }}</p>
        </div>
      </div>
    </div>
  </section>
</template>
