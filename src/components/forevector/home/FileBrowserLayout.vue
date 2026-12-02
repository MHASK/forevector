<script setup lang="ts">
import { ref } from 'vue'

import { useViewportKind } from '@open-pencil/vue/editor/viewport-kind'
import { useMessages } from '@open-pencil/vue/i18n'

import { fileBrowser } from './ui'

/**
 * Forevector: Home as Figma's file browser: the places on the side, the page's header with what
 * can be created, then its files. Phones get the places and the search above the files instead
 * of the sidebar, so either shows once. Files dragged over the main area are imported, with an
 * outline and a line saying so while they hover.
 */
const emit = defineEmits<{ dropFiles: [transfer: DataTransfer] }>()
const { isMobile } = useViewportKind()
const ui = fileBrowser()
const files = useMessages('files')

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false
/** Entered and not yet left: children fire their own enter and leave as the drag crosses them. */
const depth = ref(0)
function enter(event: DragEvent) {
  if (!hasFiles(event)) return
  event.preventDefault()
  depth.value++
}
function over(event: DragEvent) {
  if (!hasFiles(event)) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
}
function leave(event: DragEvent) {
  if (hasFiles(event)) depth.value = Math.max(0, depth.value - 1)
}
function drop(event: DragEvent) {
  if (!event.dataTransfer || !hasFiles(event)) return
  // The window would otherwise open them as File → Open does.
  event.preventDefault()
  event.stopPropagation()
  depth.value = 0
  emit('dropFiles', event.dataTransfer)
}
</script>

<template>
  <div :class="ui.frame()" data-file-browser>
    <slot v-if="!isMobile" name="sidebar" />
    <main :class="ui.main()" @dragenter="enter" @dragover="over" @dragleave="leave" @drop="drop">
      <slot name="header" />
      <div :class="ui.scroll()">
        <div :class="ui.content()">
          <div v-if="isMobile && $slots.locations" :class="ui.phone()">
            <slot name="locations" />
          </div>
          <slot />
        </div>
      </div>
      <div v-if="depth > 0" :class="ui.drop()" data-test-id="home-drop" aria-hidden="true">
        <p :class="ui.dropText()">{{ files.importDrop }}</p>
      </div>
    </main>
  </div>
</template>
