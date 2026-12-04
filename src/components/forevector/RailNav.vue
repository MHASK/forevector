<script lang="ts">
/** A view the rail picks; the host decides what each one shows. */
export type RailView = 'file' | 'brand' | 'checks' | 'agents' | 'settings'
</script>

<script setup lang="ts">
/**
 * The nav rail the Design editor and the canvas share, where Figma UI3 has it: Home on top, then
 * File (pages and layers), Brand (the design system), Checks (what breaks it) and Agents (the
 * chat), which share the one pane beside it, and Settings at the bottom. 57px wide with its
 * border, 32px icon tiles over 10px labels on a 56px pitch (tokens/figma-ui3-layout.json). Each
 * tile is drawn as one of Aura's sidebar rows (theme/forevector/left-pane.ts). The host says which
 * item is pressed and what a press does.
 */
import type { Component } from 'vue'
// Agents use Aura's Bot icon, so they never read as the Comment tool's speech bubble.
import IconAgents from '~icons/lucide/bot'
import IconFile from '~icons/lucide/file'
import IconHome from '~icons/lucide/house'
import IconChecks from '~icons/lucide/list-checks'
import IconSettings from '~icons/lucide/settings'
import IconBrand from '~icons/lucide/swatch-book'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { fvMessages as t } from '@/app/forevector/messages'
import { sidebar } from '@/theme/forevector/left-pane'

const {
  pressed,
  agentKeys,
  agentAsks = 0
} = defineProps<{
  pressed: (view: RailView) => boolean
  /** The shortcut that shows the agents, announced on their item. */
  agentKeys?: string
  /** Forevector: how many questions from agents wait in the chat while it is closed: a quiet count. */
  agentAsks?: number
}>()
const work = useMessages('work/agent')
const emit = defineEmits<{ home: []; pick: [view: RailView] }>()

const views: { view: RailView; label: string; icon: Component }[] = [
  { view: 'file', label: t.file, icon: IconFile },
  { view: 'brand', label: t.brand.title, icon: IconBrand },
  { view: 'checks', label: t.railChecks, icon: IconChecks },
  { view: 'agents', label: t.agents, icon: IconAgents }
]

const item = sidebar.railItem
const tile = sidebar.railTile
</script>

<template>
  <nav
    data-test-id="fv-nav-rail"
    :aria-label="t.railLabel"
    :class="[
      sidebar.root,
      'flex w-[3.5625rem] shrink-0 flex-col items-center gap-1 pt-2 select-none'
    ]"
  >
    <button
      type="button"
      data-test-id="fv-rail-home"
      :class="item"
      :aria-label="t.backToFiles"
      @click="emit('home')"
    >
      <span :class="tile"><IconHome class="size-4" /></span>
      {{ t.canvas.home }}
    </button>
    <div :class="sidebar.railRule" aria-hidden="true" />
    <button
      v-for="entry in views"
      :key="entry.view"
      type="button"
      v-test-id="`fv-rail-${entry.view}`"
      :aria-pressed="pressed(entry.view)"
      :aria-keyshortcuts="entry.view === 'agents' ? agentKeys : undefined"
      :class="item"
      @click="emit('pick', entry.view)"
    >
      <span :class="[tile, 'relative']">
        <component :is="entry.icon" class="size-4" />
        <span
          v-if="entry.view === 'agents' && agentAsks > 0"
          data-test-id="fv-rail-agents-asks"
          aria-hidden="true"
          class="absolute inset-e-0.5 top-0.5 text-3xs leading-none font-medium text-sidebar-fg tabular-nums"
        >
          {{ agentAsks }}
        </span>
      </span>
      {{ entry.label }}
      <span v-if="entry.view === 'agents' && agentAsks > 0" class="sr-only">
        {{ work.asksWaiting(agentAsks) }}
      </span>
    </button>
    <button
      type="button"
      data-test-id="fv-rail-settings"
      :aria-pressed="pressed('settings')"
      :class="[item, 'mt-auto']"
      @click="emit('pick', 'settings')"
    >
      <span :class="tile"><IconSettings class="size-4" /></span>
      {{ t.railSettings }}
    </button>
  </nav>
</template>
