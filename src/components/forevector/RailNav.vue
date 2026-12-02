<script lang="ts">
/** A view the rail picks; the host decides what each one shows. */
export type RailView = 'file' | 'brand' | 'checks' | 'agents' | 'settings'
</script>

<script setup lang="ts">
/**
 * The nav rail the Design editor and the canvas share, as Figma UI3's: Home on top, then File
 * (pages and layers), Brand (the design system), Checks (what breaks it) and Agents (the chat),
 * which share the one pane beside it, and Settings at the bottom. 57px wide with its border, 32px
 * icon tiles over 10px labels on a 56px pitch (tokens/figma-ui3-layout.json). The host says which
 * item is pressed and what a press does.
 */
import type { Component } from 'vue'
import IconFile from '~icons/lucide/file'
import IconHome from '~icons/lucide/house'
import IconChecks from '~icons/lucide/list-checks'
import IconAgents from '~icons/lucide/message-square'
import IconSettings from '~icons/lucide/settings'
import IconBrand from '~icons/lucide/swatch-book'

import { fvMessages as t } from '@/app/forevector/messages'

const { pressed, agentKeys } = defineProps<{
  pressed: (view: RailView) => boolean
  /** The shortcut that shows the agents, announced on their item. */
  agentKeys?: string
}>()
const emit = defineEmits<{ home: []; pick: [view: RailView] }>()

const views: { view: RailView; label: string; icon: Component }[] = [
  { view: 'file', label: t.file, icon: IconFile },
  { view: 'brand', label: t.brand.title, icon: IconBrand },
  { view: 'checks', label: t.railChecks, icon: IconChecks },
  { view: 'agents', label: t.agents, icon: IconAgents }
]

const item =
  'group flex w-full cursor-pointer flex-col items-center gap-0.5 pb-2 text-3xs leading-3.5 font-medium text-surface outline-none'
const tile =
  'flex size-8 items-center justify-center rounded-[0.3125rem] text-surface transition-colors group-hover:bg-hover group-focus-visible:ring-1 group-focus-visible:ring-panel-focus group-aria-pressed:bg-panel-selected-muted'
</script>

<template>
  <nav
    data-test-id="fv-nav-rail"
    :aria-label="t.railLabel"
    class="flex w-[3.5625rem] shrink-0 flex-col items-center gap-1 border-e border-border bg-panel pt-2 select-none"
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
    <div class="mt-1 mb-2 h-px w-6 bg-border" aria-hidden="true" />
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
      <span :class="tile"><component :is="entry.icon" class="size-4" /></span>
      {{ entry.label }}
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
