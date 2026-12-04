<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import { clamp } from 'es-toolkit'
import { SplitterGroup, SplitterPanel, SplitterResizeHandle } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, ref, useTemplateRef, watch } from 'vue'

import { useViewportKind } from '@open-pencil/vue/editor/viewport-kind'
import { useMessages } from '@open-pencil/vue/i18n'

import { dismissLostLink, lostLink } from '@/app/forevector/character/lost'
import { homeLocation } from '@/app/home/location'
import {
  HOME_SIDEBAR_REM,
  loadHomeSidebarWidth,
  remToRowPercent,
  rowPercentToRem,
  saveHomeSidebarWidth
} from '@/app/shell/layout-storage'
import splitterTheme from '@/theme/splitter'

import NotFoundPage from './NotFoundPage.vue'
import { fileBrowser } from './ui'

/**
 * Forevector: Home as Figma's file browser: the places on the side, the page's header with what
 * can be created, then its files. Phones get the places and the search above the files instead
 * of the sidebar, so either shows once. Files dragged over the main area are imported, with an
 * outline and a line saying so while they hover. A broken or expired link shows the lost page in
 * place of the files.
 */
// Forevector: a `bare` page, such as the Board or Home's list, lays out and scrolls its own parts.
const { bare = false } = defineProps<{ bare?: boolean }>()
const emit = defineEmits<{ dropFiles: [transfer: DataTransfer] }>()
const { isMobile } = useViewportKind()
const ui = fileBrowser()
const files = useMessages('files')
const work = useMessages('work/home')
const splitter = tv(splitterTheme)({ direction: 'horizontal' })
const row = useTemplateRef('row')
const sidebarPanel = useTemplateRef('sidebarPanel')
const { width: rowWidth } = useElementSize(() => {
  const element: unknown = row.value?.$el
  return element instanceof HTMLElement ? element : null
})
const sidebarRem = ref(loadHomeSidebarWidth())
const sidebarSize = computed(() => remToRowPercent(sidebarRem.value, rowWidth.value))
const sidebarMinimum = computed(() => remToRowPercent(HOME_SIDEBAR_REM.min, rowWidth.value))
const sidebarMaximum = computed(() =>
  Math.max(sidebarMinimum.value, remToRowPercent(HOME_SIDEBAR_REM.max, rowWidth.value))
)
const keyStep = computed(() => remToRowPercent(HOME_SIDEBAR_REM.step, rowWidth.value))
let displayedLayout: number[] = []
let resizing = false
const RESIZE_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'Home', 'End'])
function finishResize() {
  if (!resizing) return
  resizing = false
  const size = displayedLayout[0]
  if (size === undefined || rowWidth.value <= 0) return
  const rem = clamp(
    rowPercentToRem(size, rowWidth.value),
    HOME_SIDEBAR_REM.min,
    HOME_SIDEBAR_REM.max
  )
  if (Math.abs(rem - sidebarRem.value) < 1e-3) return
  sidebarRem.value = rem
  saveHomeSidebarWidth(rem)
}
function onDragging(dragging: boolean) {
  if (dragging) resizing = true
  else finishResize()
}
function onResizeKeyDown(event: KeyboardEvent) {
  if (RESIZE_KEYS.has(event.key)) resizing = true
}
function onResizeKeyHandled(event: KeyboardEvent) {
  if (RESIZE_KEYS.has(event.key)) finishResize()
}
function resetSidebar() {
  sidebarRem.value = HOME_SIDEBAR_REM.initial
  saveHomeSidebarWidth(HOME_SIDEBAR_REM.initial)
  sidebarPanel.value?.resize(sidebarSize.value)
}
// Choosing another place on Home goes on from the lost page too.
watch(homeLocation, dismissLostLink)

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
  <!-- Forevector: the sidebar's edge drags as the editor's sidebars' do (the same splitter handle,
       `EditorWorkspace.vue`), its width kept on this device in rem (`app/shell/layout-storage.ts`);
       the arrow keys move it too, and a double click puts it back to its first width. The splitter
       takes percent of the row, so the sizes follow the row's measured width. -->
  <SplitterGroup
    ref="row"
    direction="horizontal"
    :keyboard-resize-by="keyStep"
    :class="ui.frame()"
    data-file-browser
    @layout="displayedLayout = $event"
    @keydown="onResizeKeyHandled"
  >
    <template v-if="!isMobile && $slots.sidebar">
      <SplitterPanel
        id="home-sidebar"
        ref="sidebarPanel"
        :order="0"
        :default-size="sidebarSize"
        :min-size="sidebarMinimum"
        :max-size="sidebarMaximum"
        class="flex"
      >
        <slot name="sidebar" />
      </SplitterPanel>
      <SplitterResizeHandle
        data-test-id="home-sidebar-handle"
        :aria-label="work.resizeSidebar"
        :class="splitter.handle()"
        @dragging="onDragging"
        @keydown.capture="onResizeKeyDown"
        @dblclick="resetSidebar"
      >
        <div :class="splitter.divider()" />
      </SplitterResizeHandle>
    </template>
    <SplitterPanel id="home-page" :order="1" :min-size="30" class="flex min-w-0">
      <main :class="ui.main()" @dragenter="enter" @dragover="over" @dragleave="leave" @drop="drop">
        <slot name="header" />
        <div :class="bare ? ui.bare() : ui.scroll()">
          <div :class="bare ? ui.bare() : ui.content()">
            <!-- A link that led nowhere lands here: the lost page, until the person goes on. -->
            <NotFoundPage v-if="lostLink" :detail="lostLink" @home="dismissLostLink" />
            <template v-else>
              <div v-if="isMobile && $slots.locations" :class="ui.phone()">
                <slot name="locations" />
              </div>
              <slot />
            </template>
          </div>
        </div>
        <div v-if="depth > 0" :class="ui.drop()" data-test-id="home-drop" aria-hidden="true">
          <p :class="ui.dropText()">{{ files.importDrop }}</p>
        </div>
      </main>
    </SplitterPanel>
  </SplitterGroup>
</template>
