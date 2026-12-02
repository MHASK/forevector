<script setup lang="ts">
/**
 * The Components page's list, as Storybook's sidebar: a search field ("/" jumps to it) and a
 * create button, then a tree where each component opens to its Docs page and one story per
 * state. Colors and icons are Storybook's dark theme (research/storybook-ui.md); sizes are the
 * Variables and Styles lists' beside it (24px rows, 11px text, the same indents), so the three
 * pages line up.
 */
import { onKeyStroke, useLocalStorage } from '@vueuse/core'
import { computed, shallowRef, useTemplateRef, watch } from 'vue'

import {
  currentComponent,
  newComponent,
  removeComponent
} from '@/app/forevector/canvas/brand/component-view'
import { type ComponentEntry } from '@/app/forevector/canvas/brand/stories'
import { components } from '@/app/forevector/canvas/brand/system'
import { openStory, selectedStory, systemPage } from '@/app/forevector/canvas/brand/workspace'
import { fvMessages } from '@/app/forevector/messages'
import Tip from '@/components/ui/overlay/Tip.vue'

import { NAV_ROW } from './ui'

const t = fvMessages.system.story

const query = shallowRef('')
const search = useTemplateRef<HTMLInputElement>('search')
onKeyStroke('/', (event) => {
  const target = event.target
  if (systemPage.value !== 'components') return
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return
  event.preventDefault()
  search.value?.focus()
})

/** Components opened in the tree; the one shown opens with it. */
const opened = useLocalStorage<string[]>('forevector:system-story-tree', [])
watch(
  () => currentComponent.value?.name,
  (name) => {
    if (name && !opened.value.includes(name)) opened.value = [...opened.value, name]
  },
  { immediate: true }
)
function isOpen(name: string): boolean {
  return Boolean(query.value.trim()) || opened.value.includes(name)
}
/** A closed component opens and shows its Docs page; an open one closes. */
function toggle(entry: ComponentEntry) {
  if (opened.value.includes(entry.name)) {
    opened.value = opened.value.filter((name) => name !== entry.name)
    return
  }
  opened.value = [...opened.value, entry.name]
  openStory(entry.name)
}

const tree = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return components.value.flatMap((entry) => {
    if (!needle || entry.name.toLowerCase().includes(needle))
      return [{ entry, stories: entry.stories }]
    const stories = entry.stories.filter((story) => story.state.toLowerCase().includes(needle))
    return stories.length > 0 ? [{ entry, stories }] : []
  })
})

const docsShown = (name: string) =>
  currentComponent.value?.name === name && !selectedStory.value.state
const storyShown = (name: string, state: string) =>
  currentComponent.value?.name === name && selectedStory.value.state === state

// The Variables list's row geometry, in Storybook's colors.
const row = `${NAV_ROW} relative`
function tint(on: boolean): string {
  return on ? 'bg-[#006DEA] font-bold text-white' : 'text-[#C9CCCF] hover:bg-[#233952]'
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto bg-[#1B1C1D] py-1">
    <div class="mx-1.5 flex shrink-0 items-center gap-1 pt-1">
      <label
        class="flex h-6 min-w-0 flex-1 items-center gap-1.5 rounded-[0.3125rem] ps-2 pe-1.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)] focus-within:shadow-[inset_0_0_0_1px_#479DFF]"
      >
        <icon-lucide-search class="size-3 shrink-0 text-[#95999D]" aria-hidden="true" />
        <input
          ref="search"
          v-model="query"
          class="min-w-0 flex-1 bg-transparent text-[0.6875rem] text-[#C9CCCF] outline-none placeholder:text-[#95999D]"
          :placeholder="t.find"
          :aria-label="t.find"
          @keydown.stop
          @keydown.escape="query = ''"
        />
        <kbd class="font-sans text-[0.6875rem] text-[#95999D]">/</kbd>
      </label>
      <Tip :label="t.create">
        <button
          type="button"
          class="grid size-6 shrink-0 place-items-center rounded-[0.3125rem] text-[#95999D] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)] hover:text-[#479DFF]"
          :aria-label="t.create"
          @click="newComponent"
        >
          <icon-lucide-plus class="size-3.5" />
        </button>
      </Tip>
    </div>

    <div class="flex flex-col gap-1" role="tree" :aria-label="t.find">
      <p v-if="tree.length === 0" class="px-4 py-1 text-[0.6875rem] text-[#95999D]">
        {{ query ? 'No components found' : 'No components yet' }}
      </p>
      <template v-for="{ entry, stories } in tree" :key="entry.name">
        <div class="group relative" role="treeitem" :aria-expanded="isOpen(entry.name)">
          <button type="button" :class="[row, 'ps-6', tint(false)]" @click="toggle(entry)">
            <icon-lucide-chevron-right
              data-direction="reading"
              class="absolute inset-s-1.5 size-3 text-[#95999D] transition-transform"
              :class="isOpen(entry.name) && 'rotate-90'"
              aria-hidden="true"
            />
            <icon-lucide-layout-grid class="size-3.5 shrink-0 text-[#479DFF]" aria-hidden="true" />
            <span class="flex-1 truncate">{{ entry.name }}</span>
          </button>
          <Tip v-if="entry.inKit" :label="t.deleteComponent">
            <button
              type="button"
              class="absolute inset-e-2.5 top-1/2 hidden size-5 -translate-y-1/2 place-items-center rounded-[0.25rem] text-[#95999D] group-hover:grid hover:text-[#479DFF]"
              :aria-label="t.deleteComponent"
              @click="removeComponent(entry.name)"
            >
              <icon-lucide-trash-2 class="size-3" />
            </button>
          </Tip>
        </div>
        <template v-if="isOpen(entry.name)">
          <button
            v-if="!query.trim()"
            type="button"
            role="treeitem"
            :aria-selected="docsShown(entry.name)"
            :class="[row, 'ps-9', tint(docsShown(entry.name))]"
            @click="openStory(entry.name)"
          >
            <icon-lucide-file-text
              class="size-3.5 shrink-0"
              :class="docsShown(entry.name) ? 'text-white' : 'text-[#FFAE00]'"
              aria-hidden="true"
            />
            <span class="flex-1 truncate">{{ t.docs }}</span>
          </button>
          <button
            v-for="story in stories"
            :key="story.state"
            type="button"
            role="treeitem"
            :aria-selected="storyShown(entry.name, story.state)"
            :class="[row, 'ps-9', tint(storyShown(entry.name, story.state))]"
            @click="openStory(entry.name, story.state)"
          >
            <icon-lucide-bookmark
              class="size-3.5 shrink-0"
              :class="storyShown(entry.name, story.state) ? 'text-white' : 'text-[#37D5D3]'"
              aria-hidden="true"
            />
            <span class="flex-1 truncate">{{ story.state }}</span>
          </button>
        </template>
      </template>
    </div>
  </div>
</template>
