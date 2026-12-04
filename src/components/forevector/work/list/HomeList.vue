<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref, useTemplateRef, watch } from 'vue'

import { useLocale, useMessages } from '@open-pencil/vue/i18n'

import { monogram } from '@/app/forevector/work/monogram'
import {
  filterRows,
  filterUntouched,
  HOME_LIST_DISPLAY,
  projectsOf,
  rowFocusTarget,
  sortRows,
  startingFilter,
  type HomeListColumn,
  type HomeListFilter,
  type HomeListSort
} from '@/app/home/files/model'
import type { HomeFiles, HomeListRow } from '@/app/home/files/use'
import AppButton from '@/components/ui/button/AppButton.vue'
import listTheme from '@/theme/forevector/work/list'

import HomeListFilters from './HomeListFilters.vue'
import HomeListRowView from './HomeListRow.vue'

/**
 * Forevector: Home's list of files, Aura's `CloudHome` (aura-shell `components/ui/cloud-home.tsx`):
 * its toolbar with the search, the teammates' faces, the filters and Create, then a row per file,
 * newest first, walked with the arrow keys, Home and End. `projects` opens it on those projects,
 * as Drafts or a project in the sidebar does. With nothing to show it says whether nothing is
 * open, nothing is there yet, or the filters hide it (:439-467). `toolbar-end` holds the toolbar's
 * own switches after Create, as Aura's `trailing` (:84-86), the agent's toggle first.
 */
const { files, projects = [] } = defineProps<{
  files: HomeFiles
  /** The projects the list opens on, or every project. */
  projects?: readonly string[]
}>()
const emit = defineEmits<{ create: []; delete: [row: HomeListRow] }>()
defineSlots<{ 'toolbar-end'(): unknown }>()

const t = useMessages('work/home')
const fileMessages = useMessages('files')
const { locale } = useLocale()
const ui = tv(listTheme)()

const start = computed(() => startingFilter(projects))
const filter = ref<HomeListFilter>(start.value)
watch(start, (value) => {
  filter.value = value
})
const sort = ref<HomeListSort>('lastActive')
const display = ref<HomeListColumn[]>([...HOME_LIST_DISPLAY])

const members = computed(() => files.members.value)
const allProjects = computed(() => projectsOf(files.rows.value))
const rows = computed(() =>
  sortRows(filterRows(files.rows.value, filter.value, locale.value), sort.value, locale.value)
)
const untouched = computed(() => filterUntouched(filter.value, start.value))
/** Any file where the list opened, archived or not: "No open files" rather than "No files yet". */
const anyHere = computed(
  () => filterRows(files.rows.value, { ...start.value, archived: 'all' }, locale.value).length > 0
)

function clearFilters() {
  filter.value = { query: '', owners: [], projects: [], archived: 'all' }
}

const list = useTemplateRef<HTMLElement>('list')
function walk(event: KeyboardEvent) {
  const items = [...(list.value?.querySelectorAll<HTMLElement>('[data-home-row]') ?? [])]
  const index =
    document.activeElement instanceof HTMLElement ? items.indexOf(document.activeElement) : -1
  const target = rowFocusTarget(event.key, index, items.length)
  if (target === null) return
  event.preventDefault()
  items[target]?.focus()
}
</script>

<template>
  <section :class="ui.root()" :aria-label="t.homeLabel" data-test-id="home-list">
    <div :class="ui.toolbar()">
      <label :class="ui.search()">
        <icon-lucide-search :class="ui.searchIcon()" aria-hidden="true" />
        <input
          v-model="filter.query"
          :class="ui.searchInput()"
          :aria-label="t.searchFiles"
          :placeholder="t.search"
          data-test-id="home-list-search"
        />
      </label>
      <div :class="ui.space()" />
      <div v-if="members.length" :class="ui.presence()" :aria-label="t.teammates">
        <button
          v-for="member in members"
          :key="member.id"
          type="button"
          :class="ui.face({ color: member.color })"
          :data-active="member.active"
          :aria-label="member.active ? t.activeNow({ name: member.name }) : member.name"
          @click="filter = { ...filter, owners: [member.id] }"
        >
          <img
            v-if="member.image"
            :src="member.image"
            alt=""
            draggable="false"
            :class="ui.faceImage()"
          />
          <template v-else>{{ monogram(member.name) }}</template>
        </button>
      </div>
      <HomeListFilters
        v-model:filter="filter"
        v-model:sort="sort"
        v-model:display="display"
        :members="members"
        :projects="allProjects"
      />
      <AppButton
        variant="solid"
        size="xs"
        :class="ui.create()"
        :aria-label="t.createFile"
        data-test-id="home-list-create"
        @click="emit('create')"
      >
        <icon-lucide-plus />
        <span :class="ui.createLabel()">{{ t.create }}</span>
      </AppButton>
      <slot name="toolbar-end" />
    </div>
    <div :class="ui.scroll()">
      <div ref="list" :class="ui.list()" @keydown="walk">
        <HomeListRowView
          v-for="row in rows"
          :key="row.id"
          :row="row"
          :files="files"
          :display="display"
          :owners="members.length > 0"
          @delete="emit('delete', $event)"
        />
        <template v-if="!rows.length && !files.loading.value">
          <div v-if="untouched" :class="ui.empty()" data-test-id="home-list-empty">
            <p :class="ui.emptyText()">{{ anyHere ? t.noOpenFiles : t.noFilesYet }}</p>
            <AppButton variant="solid" size="sm" @click="emit('create')">
              {{ fileMessages.onboardingNewFile }}
            </AppButton>
            <AppButton
              v-if="anyHere"
              variant="ghost"
              size="sm"
              @click="filter = { ...filter, archived: 'all' }"
            >
              {{ t.showArchived }}
            </AppButton>
          </div>
          <div v-else :class="ui.empty()" data-test-id="home-list-no-matches">
            <p :class="ui.emptyText()">{{ t.noMatchingFiles }}</p>
            <AppButton variant="outline" size="sm" @click="clearFilters">
              {{ t.clearFilters }}
            </AppButton>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>
