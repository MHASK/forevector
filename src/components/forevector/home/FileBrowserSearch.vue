<script setup lang="ts">
import { templateRef } from '@vueuse/core'
import { nextTick, watch } from 'vue'

import { useViewportKind } from '@open-pencil/vue/editor/viewport-kind'
import { useMessages } from '@open-pencil/vue/i18n'

import { activeTab } from '@/app/tabs'

import { fileBrowser } from './ui'

/**
 * Forevector: the file browser's search, at the top of its sidebar as Figma's is. It searches the
 * files Home lists, and takes focus when Home shows, as the search above the files did.
 */
const query = defineModel<string>({ required: true })
const files = useMessages('files')
const { isTouch } = useViewportKind()
const ui = fileBrowser()
const input = templateRef<HTMLInputElement>('input')

function focusSearch(onCleanup: (cleanup: () => void) => void): void {
  // Focusing the field would raise a touch screen's keyboard over the page.
  const tab = activeTab.value
  if (isTouch.value || !tab || tab.kind === 'document') return
  const tabId = tab.id
  const previousFocus = document.activeElement
  if (previousFocus instanceof HTMLElement && previousFocus.closest('[role="tablist"]')) return
  let cancelled = false
  onCleanup(() => {
    cancelled = true
  })
  void nextTick(() => {
    if (cancelled || isTouch.value || activeTab.value?.id !== tabId) return
    if (document.activeElement !== previousFocus) return
    input.value?.focus({ preventScroll: true })
  })
}

watch(
  () => activeTab.value?.id,
  (_id, _previousId, onCleanup) => focusSearch(onCleanup),
  { immediate: true, flush: 'post' }
)
</script>

<template>
  <label :class="ui.searchField()">
    <icon-lucide-search :class="ui.searchIcon()" aria-hidden="true" />
    <input
      ref="input"
      v-model="query"
      type="search"
      name="file-search"
      autocomplete="off"
      :class="ui.searchInput()"
      :placeholder="files.searchPlaceholder"
      :aria-label="files.searchFiles"
    />
  </label>
</template>
