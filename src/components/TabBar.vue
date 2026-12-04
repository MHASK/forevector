<script setup lang="ts">
import { useElementSize, useWindowFocus } from '@vueuse/core'
import { TabsList, TabsRoot, TabsTrigger } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, shallowRef, useTemplateRef, watch, type ComponentPublicInstance } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  TAB_CLOSE_MIN_WIDTH_PX,
  TAB_ICON_MIN_WIDTH_PX,
  tabsFitAt,
  TRAFFIC_LIGHTS_SPACER_PX
} from '@/app/forevector/tab-strip'
import { animationsEnabled } from '@/app/shell/motion'
import { tabBarIsTitleBar, titleBar, windowButtonsShown } from '@/app/shell/title-bar'
import { openNewFileTab, useTabsStore } from '@/app/tabs'
import { DOCUMENT_KIND_ICONS } from '@/components/document/kinds'
import PreparationIndicator from '@/components/preparation/tab/PreparationIndicator.vue'
import WindowControls from '@/components/shell/WindowControls.vue'
import { useScrollOverflow } from '@/components/ui/list/useScrollOverflow'
import Tip from '@/components/ui/overlay/Tip.vue'
import tabBarTheme from '@/theme/forevector/tab-bar'

const files = useMessages('files')

const { tabs, activeTabId, switchTab, closeTab } = useTabsStore()
const tabBarStyles = tv(tabBarTheme)
const styles = computed(() => tabBarStyles())

type TabEntry = (typeof tabs.value)[number]

const root = useTemplateRef<ComponentPublicInstance>('root')
const scroller = useTemplateRef<HTMLElement>('scroller')
const { overflowing, overflowStart, overflowEnd, scrollTowardHidden } = useScrollOverflow(
  scroller,
  {
    smooth: animationsEnabled
  }
)

const windowFocused = useWindowFocus()
const trafficLightsShown = computed(
  () => titleBar.value === 'traffic-lights' && windowButtonsShown.value
)
const trafficLightsStyle = { width: `${TRAFFIC_LIGHTS_SPACER_PX}px` }

const { width: stripWidth } = useElementSize(root)
const fileTabCount = computed(() => tabs.value.filter((tab) => !tab.isHome).length)
const fitsAt = (tabWidth: number) =>
  stripWidth.value === 0 || tabsFitAt(tabWidth, fileTabCount.value, stripWidth.value)
const showIcons = computed(() => fitsAt(TAB_ICON_MIN_WIDTH_PX))
const closeOnHover = computed(() => fitsAt(TAB_CLOSE_MIN_WIDTH_PX))

function tabStyles(tab: TabEntry) {
  return tabBarStyles({
    home: tab.isHome,
    active: tab.isActive,
    dirty: tab.isDirty,
    closable: tab.isActive || closeOnHover.value,
    showIcon: showIcons.value
  })
}

function tabName(tab: TabEntry): string {
  return tab.isNewFile ? files.value.newFile : tab.name
}

const frozenWidths = shallowRef<ReadonlyMap<string, number> | null>(null)

function freezeWidths() {
  const widths = new Map<string, number>()
  for (const item of scroller.value?.querySelectorAll<HTMLElement>('[data-slot="tab-item"]') ??
    []) {
    if (item.dataset.tabId)
      widths.set(item.dataset.tabId, Number.parseFloat(getComputedStyle(item).width))
  }
  frozenWidths.value = widths
}

function frozenStyle(tabId: string) {
  const width = frozenWidths.value?.get(tabId)
  return width === undefined ? undefined : { flex: 'none', width: `${width}px` }
}

watch(
  () => tabs.value.length,
  (count, previous) => {
    if (count > previous) frozenWidths.value = null
  }
)

watch(
  [activeTabId, overflowing],
  () => {
    scroller.value?.querySelector('[data-slot="tab-item"][data-active]')?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: animationsEnabled.value ? 'smooth' : 'auto'
    })
  },
  { flush: 'post' }
)

const modelValue = computed({
  get: () => activeTabId.value,
  set: (id: string) => switchTab(id)
})

function createNewTab(event: MouseEvent): void {
  event.preventDefault()
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.blur()
  openNewFileTab()
}

function onMiddleClick(e: MouseEvent, tabId: string, isHome: boolean) {
  if (e.button === 1 && !isHome) {
    e.preventDefault()
    freezeWidths()
    void closeTab(tabId)
  }
}

function onClose(e: MouseEvent, tabId: string) {
  e.stopPropagation()
  freezeWidths()
  void closeTab(tabId)
}
</script>

<template>
  <!-- Forevector: Figma desktop's tab strip (theme/forevector/tab-bar.ts, app/forevector/tab-strip.ts):
       the window buttons' own room, Home as its house alone, flat equal tabs with separators, and
       widths that stay put while the pointer is on the strip, so closing tab after tab keeps the
       next close button under it. -->
  <TabsRoot
    v-if="tabs.length > 0"
    ref="root"
    v-model="modelValue"
    data-slot="tab-bar"
    activation-mode="automatic"
    :data-tauri-drag-region="tabBarIsTitleBar ? 'deep' : undefined"
    :data-window-blurred="windowFocused ? undefined : ''"
    :class="styles.root()"
    @pointerleave="frozenWidths = null"
  >
    <div
      v-if="trafficLightsShown"
      data-slot="traffic-lights"
      aria-hidden="true"
      :class="styles.trafficLights()"
      :style="trafficLightsStyle"
    />
    <div
      ref="scroller"
      :class="styles.scroller()"
      :data-overflow-start="overflowStart || undefined"
      :data-overflow-end="overflowEnd || undefined"
    >
      <TabsList :class="styles.list()">
        <div
          v-for="tab in tabs"
          :key="tab.id"
          data-slot="tab-item"
          :data-tab-id="tab.id"
          :data-active="tab.isActive || undefined"
          :data-tauri-drag-region="tabBarIsTitleBar ? 'false' : undefined"
          :class="tabStyles(tab).item()"
          :style="frozenStyle(tab.id)"
          @mousedown="onMiddleClick($event, tab.id, tab.isHome)"
        >
          <TabsTrigger
            :value="tab.id"
            data-test-id="tabbar-tab"
            :class="tabStyles(tab).trigger()"
            :aria-label="tab.isHome ? files.home : undefined"
            :data-active="tab.isActive || undefined"
            :data-dirty="tab.isDirty || undefined"
          >
            <icon-lucide-house v-if="tab.isHome" :class="styles.homeIcon()" />
            <template v-else>
              <span :class="tabStyles(tab).icon()">
                <!-- Forevector: an artboard canvas project, marked as Home's Canvas button is. -->
                <icon-lucide-frame v-if="tab.isCanvas" :class="styles.glyph()" />
                <PreparationIndicator
                  v-else-if="tab.isPreparing"
                  :progress="tab.preparationProgress"
                />
                <component
                  :is="DOCUMENT_KIND_ICONS[tab.fileKind]"
                  v-else-if="tab.fileKind"
                  :class="styles.glyph()"
                />
                <icon-lucide-file v-else :class="styles.glyph()" />
              </span>
              <span :class="tabStyles(tab).label()">{{ tabName(tab) }}</span>
              <span v-if="tab.isDirty" :class="tabStyles(tab).dirty()">
                <span role="img" :aria-label="files.unsavedChanges" :class="styles.dirtyDot()" />
              </span>
            </template>
          </TabsTrigger>
          <button
            v-if="!tab.isHome"
            type="button"
            data-test-id="tabbar-close"
            :class="tabStyles(tab).close()"
            :data-active="tab.isActive || undefined"
            :aria-label="files.closeTab({ name: tabName(tab) })"
            tabindex="-1"
            @click="onClose($event, tab.id)"
          >
            <icon-lucide-x :class="styles.closeIcon()" />
          </button>
        </div>
      </TabsList>
    </div>
    <!-- Sits beside the hidden tabs; it keeps its width when it switches sides, so the overflow never flips back.
         Pointer affordance only: arrow keys move between tabs and the active tab scrolls into view. -->
    <button
      v-if="overflowStart || overflowEnd"
      type="button"
      tabindex="-1"
      aria-hidden="true"
      data-test-id="tabbar-scroll"
      :class="styles.scroll()"
      :data-start="!overflowEnd || undefined"
      @click="scrollTowardHidden"
    >
      <icon-lucide-chevron-right
        v-if="overflowEnd"
        data-direction="reading"
        :class="styles.scrollIcon()"
      />
      <icon-lucide-chevron-left v-else data-direction="reading" :class="styles.scrollIcon()" />
    </button>
    <Tip :label="files.newFile" side="bottom">
      <button
        type="button"
        data-test-id="tabbar-new"
        :aria-label="files.newFile"
        :class="styles.newTab()"
        @click="createNewTab"
      >
        <icon-lucide-plus :class="styles.newIcon()" />
      </button>
    </Tip>
    <!-- Forevector: the window buttons in the measured panel look, as the strip (theme/forevector/chrome.css). -->
    <WindowControls
      v-if="titleBar === 'window-controls' && windowButtonsShown"
      data-fv-chrome
      class="ltr:ms-auto"
    />
  </TabsRoot>
</template>
