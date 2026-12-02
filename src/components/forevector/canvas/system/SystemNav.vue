<script setup lang="ts">
/**
 * The design system's pages in the left pane, as Figma lists pages: three plain rows that never
 * move, the one shown tinted. Under them, one area shows what that page holds: the collections and
 * the open one's groups (as Figma's variables view), the style groups, or the components and their
 * stories (StorySidebar).
 */
import { compact } from 'es-toolkit'
import { computed, shallowRef, type Component } from 'vue'
import IconComponent from '~icons/lucide/component'
import IconStyles from '~icons/lucide/palette'
import IconVariables from '~icons/lucide/variable'

import { system, systemTokens } from '@/app/forevector/canvas/brand/system'
import { editTokens } from '@/app/forevector/canvas/brand/token/store'
import {
  addCollection,
  collections,
  groupOf,
  renameGroup,
  variables
} from '@/app/forevector/canvas/brand/variables'
import {
  openVariables,
  systemCollection,
  systemGroup,
  systemPage,
  type SystemPage
} from '@/app/forevector/canvas/brand/workspace'
import { layersWidth, LAYERS_COLUMN } from '@/app/forevector/canvas/layout'
import { fvMessages } from '@/app/forevector/messages'
import IconButton from '@/components/ui/button/IconButton.vue'

import ResizeDivider from '../ResizeDivider.vue'
import { vSelectOnMount } from './select-on-mount'
import StorySidebar from './StorySidebar.vue'
import { NAV_ROW, navTint } from './ui'

const { maxWidth } = defineProps<{ maxWidth: number }>()
const t = fvMessages.system

const PAGES: { page: SystemPage; icon: Component }[] = [
  { page: 'variables', icon: IconVariables },
  { page: 'styles', icon: IconStyles },
  { page: 'components', icon: IconComponent }
]

const all = computed(() => (systemTokens.value ? collections(systemTokens.value) : []))
const current = computed(
  () => all.value.find((collection) => collection.name === systemCollection.value) ?? all.value[0]
)

/** The open collection's groups, nested as their names nest, with how many variables each holds. */
const groups = computed(() => {
  const store = systemTokens.value
  const collection = current.value
  if (!store || !collection) return []
  const counts = new Map<string, number>()
  for (const row of variables(store, collection)) {
    const parts = compact(groupOf(row.name).group.split(' / '))
    for (let depth = 1; depth <= parts.length; depth++) {
      const path = parts.slice(0, depth).join(' / ')
      counts.set(path, (counts.get(path) ?? 0) + 1)
    }
  }
  return [...counts]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, count]) => ({
      path,
      leaf: path.split(' / ').at(-1) ?? path,
      depth: path.split(' / ').length - 1,
      count
    }))
})

/** A group renamed in place (double-click): every variable under it moves, aliases follow. */
const renamingGroup = shallowRef<string | null>(null)
function commitGroup(collection: string, path: string, event: Event) {
  const leaf = (event.target as HTMLInputElement).value.trim().replaceAll(/[./]/g, '-')
  renamingGroup.value = null
  const parts = path.split(' / ')
  if (!leaf || leaf === parts.at(-1)) return
  const from = parts.join('.')
  const to = [...parts.slice(0, -1), leaf].join('.')
  editTokens((store) => renameGroup(store, from, to))
  openVariables(collection, [...parts.slice(0, -1), leaf].join(' / '))
}

// Styles, grouped as the Styles page lists them; a row scrolls the page to its group.
const styleGroups = computed(() => [
  {
    id: 'fv-text-styles',
    label: t.textStyles,
    styles: (system.value?.textStyles ?? []).map((style) => ({ name: style.name, swatch: '' }))
  },
  {
    id: 'fv-color-styles',
    label: t.colorStyles,
    styles: (system.value?.colors ?? []).map((color) => ({ name: color.name, swatch: color.value }))
  }
])
function showStyles(id: string) {
  document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
}

const naming = shallowRef(false)
function createCollection(event: Event) {
  const name = (event.target as HTMLInputElement).value.trim().replaceAll('/', '-')
  naming.value = false
  if (!name) return
  editTokens((store) => addCollection(store, name))
  openVariables(name)
}

const row = NAV_ROW
const tint = navTint
</script>

<template>
  <aside
    class="relative flex shrink-0 flex-col border-e border-white/[0.07] bg-[#2c2c2c]"
    :style="{ width: `${Math.min(layersWidth, maxWidth)}px` }"
    :aria-label="t.title"
  >
    <div class="flex h-10 shrink-0 flex-col justify-center ps-4 pe-2">
      <h2 class="truncate text-[0.8125rem] leading-4 font-semibold text-white">
        {{ system?.name || t.title }}
      </h2>
      <p class="truncate text-[0.6875rem] leading-4 text-white/45">{{ t.title }}</p>
    </div>
    <nav class="flex shrink-0 flex-col gap-1 py-1" :aria-label="t.title">
      <button
        v-for="entry in PAGES"
        :key="entry.page"
        type="button"
        :class="[row, tint(systemPage === entry.page)]"
        :aria-current="systemPage === entry.page ? 'page' : undefined"
        @click="
          entry.page === 'variables'
            ? openVariables(current?.name ?? '')
            : (systemPage = entry.page)
        "
      >
        <component :is="entry.icon" class="size-3.5 shrink-0 text-white/55" aria-hidden="true" />
        <span class="flex-1 truncate">{{ t.pages[entry.page] }}</span>
      </button>
    </nav>
    <!-- What the page shown holds; the three pages above never move. -->
    <div
      v-if="systemPage === 'variables'"
      class="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto border-t border-white/[0.07] py-1"
    >
      <div class="flex h-7 items-center ps-4 pe-1.5 pt-1">
        <span class="flex-1 text-[0.6875rem] font-medium text-white/45">{{ t.collections }}</span>
        <IconButton :label="t.newCollection" @click="naming = true">
          <icon-lucide-plus class="size-3.5" />
        </IconButton>
      </div>
      <input
        v-if="naming"
        class="mx-1.5 h-6 w-[calc(100%-0.75rem)] rounded-[0.375rem] border border-[#0c8ce9] bg-[#383838] px-2.5 text-[0.75rem] text-white outline-none"
        :aria-label="t.collectionName"
        :placeholder="t.collectionName"
        autofocus
        @keydown.stop
        @keydown.enter="createCollection"
        @keydown.escape="naming = false"
        @blur="createCollection"
      />
      <template v-for="collection in all" :key="collection.name">
        <button
          type="button"
          :class="[row, 'ps-6', tint(collection === current && !systemGroup)]"
          @click="openVariables(collection.name)"
        >
          <span class="flex-1 truncate">{{ collection.name }}</span>
          <span v-if="collection.modes.length > 1" class="text-[0.6875rem] text-white/40">
            {{ collection.modes.length }} modes
          </span>
        </button>
        <template v-if="collection === current">
          <template v-for="group in groups" :key="group.path">
            <input
              v-if="renamingGroup === group.path"
              v-select-on-mount
              class="mx-1.5 h-6 w-[calc(100%-0.75rem)] rounded-[0.375rem] border border-[#0c8ce9] bg-[#383838] px-2.5 text-[0.75rem] text-white outline-none"
              :style="{ paddingInlineStart: `${1.75 + group.depth * 0.75}rem` }"
              :value="group.leaf"
              aria-label="Group name"
              @keydown.stop
              @keydown.enter="commitGroup(collection.name, group.path, $event)"
              @keydown.escape="renamingGroup = null"
              @blur="commitGroup(collection.name, group.path, $event)"
            />
            <button
              v-else
              type="button"
              :class="[row, tint(systemGroup === group.path)]"
              :style="{ paddingInlineStart: `${2.25 + group.depth * 0.75}rem` }"
              @click="openVariables(collection.name, group.path)"
              @dblclick="renamingGroup = group.path"
            >
              <span class="flex-1 truncate text-white/75">{{ group.leaf }}</span>
              <span class="text-[0.6875rem] text-white/35 tabular-nums">{{ group.count }}</span>
            </button>
          </template>
        </template>
      </template>
    </div>
    <div
      v-else-if="systemPage === 'styles'"
      class="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto border-t border-white/[0.07] py-1"
    >
      <template v-for="group in styleGroups" :key="group.id">
        <button
          type="button"
          class="flex h-7 items-center ps-4 pe-1.5 pt-1 text-start text-[0.6875rem] font-medium text-white/45 hover:text-white/70"
          @click="showStyles(group.id)"
        >
          {{ group.label }}
        </button>
        <button
          v-for="style in group.styles"
          :key="style.name"
          type="button"
          :class="[row, 'ps-6', tint(false)]"
          @click="showStyles(group.id)"
        >
          <span
            v-if="style.swatch"
            class="size-3 shrink-0 rounded-[0.1875rem] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.15)]"
            :style="{ background: style.swatch }"
          />
          <span class="flex-1 truncate">{{ style.name }}</span>
        </button>
      </template>
    </div>
    <StorySidebar v-else class="border-t border-white/[0.07]" />
    <ResizeDivider
      v-model="layersWidth"
      :limits="LAYERS_COLUMN"
      :max="maxWidth"
      :label="fvMessages.canvas.resizeLayers"
      :accent="false"
    />
  </aside>
</template>
