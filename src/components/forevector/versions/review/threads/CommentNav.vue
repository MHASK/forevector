<script setup lang="ts">
import { matchesKeyboardEvent } from '@tanstack/hotkeys'
import { useEventListener } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { formatShortcut } from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'

import { commentNav, type NavDirection } from '@/app/forevector/versions/review/threads'
import type { Thread } from '@/app/forevector/versions/types'
import AppButton from '@/components/ui/button/AppButton.vue'
import threadsTheme from '@/theme/forevector/versions/review/threads'

/**
 * Forevector: Previous and Next comment over the change, Aura's `CommentNav`: each shows only
 * while a thread lies that way, with how many, centred at the top and the bottom; ⌥⌘K and ⌥⌘J do
 * the same. They walk every thread on the branch in the change set's order, from the one open.
 */
const { ordered, current } = defineProps<{
  ordered: readonly Thread[]
  current: string | null
}>()
const emit = defineEmits<{ go: [thread: Thread] }>()

const t = useMessages('work/versions')
const ui = tv(threadsTheme)()
const previousKey = formatShortcut('Mod+Alt+K') ?? ''
const nextKey = formatShortcut('Mod+Alt+J') ?? ''

const state = computed(() => commentNav(ordered, current))

function go(direction: NavDirection): void {
  const thread = state.value[direction]
  if (thread) emit('go', thread)
}

/** ⌥⌘K walks back, ⌥⌘J on. */
function chordDirection(event: KeyboardEvent): NavDirection | null {
  if (matchesKeyboardEvent(event, 'Mod+Alt+K')) return 'previous'
  if (matchesKeyboardEvent(event, 'Mod+Alt+J')) return 'next'
  return null
}

useEventListener(
  window,
  'keydown',
  (event: KeyboardEvent) => {
    const direction = chordDirection(event)
    if (!direction) return
    event.preventDefault()
    event.stopPropagation()
    go(direction)
  },
  { capture: true }
)
</script>

<template>
  <div v-if="state.previousCount > 0" :class="[ui.nav(), ui.navTop()]">
    <AppButton
      variant="outline"
      size="sm"
      :class="ui.navButton()"
      data-test-id="review-previous-comment"
      @click="go('previous')"
    >
      <template #leading><icon-lucide-arrow-up data-direction="physical" /></template>
      {{ t.reviewPreviousComment }}
      <span :class="ui.navCount()">{{ state.previousCount }}</span>
      <kbd :class="ui.navKey()">{{ previousKey }}</kbd>
    </AppButton>
  </div>
  <div v-if="state.nextCount > 0" :class="[ui.nav(), ui.navBottom()]">
    <AppButton
      variant="outline"
      size="sm"
      :class="ui.navButton()"
      data-test-id="review-next-comment"
      @click="go('next')"
    >
      <template #leading><icon-lucide-arrow-down data-direction="physical" /></template>
      {{ t.reviewNextComment }}
      <span :class="ui.navCount()">{{ state.nextCount }}</span>
      <kbd :class="ui.navKey()">{{ nextKey }}</kbd>
    </AppButton>
  </div>
</template>
