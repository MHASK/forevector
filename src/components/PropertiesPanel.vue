<script setup lang="ts">
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, nextTick, useTemplateRef, watch, watchEffect } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'
import { useMessages } from '@open-pencil/vue/i18n'

import type { PropertiesTab } from '@/app/ai/chat/panel'
import { useAIChat } from '@/app/ai/chat/use'
import { isVersionHistoryOpen } from '@/app/cloud/integration'
import { useEditorStore } from '@/app/editor/active-store'
import { DEV_CODE_TAB, devCodeTabShown } from '@/app/forevector/inspect/mode'
import { fvMessages } from '@/app/forevector/messages'
import { useChangesView } from '@/app/forevector/reviews/changes-view'
import { usePanelReview } from '@/app/forevector/reviews/panel'
import { isFileHistoryOpen } from '@/app/forevector/versions/history/state'
import { editorMode } from '@/app/forevector/workspace'
import { CloudVersionHistory } from '@/components/cloud/integration'
// Forevector: the Prototype tab (prototype/), beside Design.
import PrototypePanel from '@/components/forevector/prototype/PrototypePanel.vue'
// Forevector: the review header over the tabs, and the Changes, Reviews and Checks tabs it decides on.
import PanelChanges from '@/components/forevector/reviews/panel/PanelChanges.vue'
import PanelChecks from '@/components/forevector/reviews/panel/PanelChecks.vue'
import PanelFooter from '@/components/forevector/reviews/panel/PanelFooter.vue'
import PanelHeader from '@/components/forevector/reviews/panel/PanelHeader.vue'
import PanelReviews from '@/components/forevector/reviews/panel/PanelReviews.vue'
import FileHistoryPanel from '@/components/forevector/versions/history/FileHistoryPanel.vue'
// Forevector: Figma UI3's tab pills (research/figma-design-panel.md) in place of upstream's underline.
import propertiesTabsTheme from '@/theme/forevector/properties-tabs'

import CodePanel from './CodePanel.vue'
import CommentsPanel from './comments/CommentsPanel.vue'
import DesignPanel from './DesignPanel.vue'
import ZoomDropdown from './editor/ZoomDropdown.vue'
// Forevector: Dev Mode's Inspect tab, the selection read out for building it.
import InspectPanel from './forevector/inspect/InspectPanel.vue'
import AnimatePanel from './slides/animate/AnimatePanel.vue'

const propertiesTabs = tv(propertiesTabsTheme)

const { activeTab } = useAIChat()
const panels = useMessages('panels')
const slideMessages = useMessages('slides')
const prototypeMessages = useMessages('panels/prototype')
const store = useEditorStore()

const tabStyles = propertiesTabs()
// Forevector: the toolbelt's mode picks the main tab (Design, or Inspect in Dev Mode), the chat
// lives in the rail's Agents view and design lint in its Checks view, so the panel shows only the
// tabs that belong to the mode.
const devMode = computed(() => editorMode.value === 'dev')
/** The Comment tool turns the sidebar into the comments list, as in Figma; the tabs keep their state. */
const commenting = computed(() => store.state.activeTool === 'COMMENT')
/** Version history takes the sidebar while it is open, for the document and a version alike. */
// Forevector: every file's version history (versions/history), beside upstream's for team links.
const fileHistory = computed(() => isFileHistoryOpen(store))
const history = computed(() => isVersionHistoryOpen(store) || fileHistory.value)

/** Whether the document is a deck, whose slides and layers animate. */
const animates = computed(() => resolveEditorProfile(store.state).filmstrip)
// A design opened on the Animate tab shows Design instead.
watchEffect(() => {
  if (!animates.value && activeTab.value === 'animate') activeTab.value = 'design'
})
// Forevector: only a design file has a Prototype tab (a deck animates, a board keeps frames shut).
const prototypes = computed(
  () => !devMode.value && !animates.value && resolveEditorProfile(store.state).framesOpen
)
watchEffect(() => {
  if (!prototypes.value && activeTab.value === 'prototype')
    activeTab.value = devMode.value ? 'code' : 'design'
})

// Forevector: tasks live on the Home Board only, so the editor has no Tasks tab.
// Forevector: Dev Mode's Code tab, the editable code, beside Inspect; also a state of its own.
const inspectMessages = useMessages('panels/inspect')
const panelTab = computed({
  get: (): string => (devMode.value && devCodeTabShown.value ? DEV_CODE_TAB : activeTab.value),
  set: (tab: string) => {
    devCodeTabShown.value = tab === DEV_CODE_TAB
    if (tab !== DEV_CODE_TAB) activeTab.value = tab as PropertiesTab
  }
})
watch(activeTab, () => {
  devCodeTabShown.value = false
})

// Forevector: the review header's state (reviews/header.ts) shows the Changes, Reviews and Checks
// tabs; one that goes away hands back to the mode's main tab, and one opened from elsewhere
// scrolls into the row.
const reviewText = useMessages('reviews/panel')
const reviewPanel = usePanelReview(() => store)
const reviewTabs = computed(() => reviewPanel.header.value.tabs)
const changesView = useChangesView(
  () => store,
  reviewPanel,
  () => panelTab.value === 'changes' && !commenting.value && !history.value
)
watchEffect(() => {
  const tabs = reviewTabs.value
  const tab = activeTab.value
  if (
    (tab === 'changes' && tabs.changes === null) ||
    (tab === 'reviews' && tabs.reviews === null) ||
    (tab === 'checks' && !tabs.checks)
  )
    activeTab.value = devMode.value ? 'code' : 'design'
})
const tabList = useTemplateRef<{ $el: HTMLElement }>('tabList')
watch(panelTab, async (tab) => {
  await nextTick()
  tabList.value?.$el
    .querySelector(`[data-state=active][role=tab]`)
    ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  void tab
})
</script>

<template>
  <!-- Forevector: Aura's right rail stands on the ground colour (`.ui-details-rail`, --ui-bg). -->
  <aside
    data-test-id="properties-panel"
    class="flex min-w-0 flex-1 flex-col overflow-hidden border-s border-border bg-canvas"
    style="contain: paint layout style"
  >
    <FileHistoryPanel v-if="fileHistory" />
    <CloudVersionHistory v-else-if="history" />
    <CommentsPanel v-else-if="commenting" />
    <PanelHeader
      v-if="!commenting && !history"
      :review="reviewPanel"
      @open-reviews="activeTab = 'reviews'"
    />
    <TabsRoot
      v-show="!commenting && !history"
      v-model="panelTab"
      class="flex min-h-0 flex-1 flex-col"
    >
      <TabsList ref="tabList" :class="tabStyles.list()">
        <TabsTrigger
          v-if="!devMode"
          value="design"
          data-test-id="properties-tab-design"
          :class="tabStyles.trigger()"
        >
          {{ panels.design }}
        </TabsTrigger>
        <TabsTrigger
          v-else
          value="code"
          data-test-id="properties-tab-code"
          :class="tabStyles.trigger()"
        >
          {{ fvMessages.inspect }}
        </TabsTrigger>
        <TabsTrigger
          v-if="devMode"
          :value="DEV_CODE_TAB"
          data-test-id="properties-tab-dev-code"
          :class="tabStyles.trigger()"
        >
          {{ inspectMessages.codeTab }}
        </TabsTrigger>
        <!-- Forevector: Prototype, beside Design, as Figma UI3's tabs. -->
        <TabsTrigger
          v-if="prototypes"
          value="prototype"
          data-test-id="properties-tab-prototype"
          :class="tabStyles.trigger()"
        >
          {{ prototypeMessages.tabPrototype }}
        </TabsTrigger>
        <TabsTrigger
          v-if="animates && !devMode"
          value="animate"
          data-test-id="properties-tab-animate"
          :class="tabStyles.trigger()"
        >
          <icon-lucide-wand-sparkles :class="tabStyles.icon()" aria-hidden="true" />
          <span :class="tabStyles.label()">{{ slideMessages.animate }}</span>
        </TabsTrigger>
        <TabsTrigger
          v-if="reviewTabs.changes !== null"
          value="changes"
          data-test-id="properties-tab-changes"
          :class="tabStyles.trigger()"
        >
          {{ reviewText.changes }}
          <span v-if="reviewTabs.changes" :class="tabStyles.count()">{{ reviewTabs.changes }}</span>
        </TabsTrigger>
        <TabsTrigger
          v-if="reviewTabs.reviews !== null"
          value="reviews"
          data-test-id="properties-tab-reviews"
          :class="tabStyles.trigger()"
        >
          {{ reviewText.reviews }}
          <span v-if="reviewTabs.reviews" :class="tabStyles.count()">{{ reviewTabs.reviews }}</span>
        </TabsTrigger>
        <TabsTrigger
          v-if="reviewTabs.checks"
          value="checks"
          data-test-id="properties-tab-checks"
          :class="tabStyles.trigger()"
        >
          {{ reviewText.checks }}
        </TabsTrigger>
        <ZoomDropdown
          v-if="
            panelTab === 'design' ||
            panelTab === 'code' ||
            panelTab === DEV_CODE_TAB ||
            panelTab === 'prototype'
          "
        />
      </TabsList>

      <TabsContent
        value="design"
        class="flex min-h-0 flex-1 flex-col"
        :force-mount="true"
        :hidden="panelTab !== 'design'"
      >
        <DesignPanel />
      </TabsContent>

      <!-- Forevector: the Prototype tab's body, built while it shows. -->
      <TabsContent
        v-if="prototypes"
        value="prototype"
        class="flex min-h-0 flex-1 flex-col"
        :hidden="panelTab !== 'prototype'"
      >
        <PrototypePanel v-if="panelTab === 'prototype'" />
      </TabsContent>

      <TabsContent
        v-if="animates"
        value="animate"
        class="flex min-h-0 flex-1 flex-col"
        :hidden="panelTab !== 'animate'"
      >
        <AnimatePanel v-if="panelTab === 'animate'" />
      </TabsContent>

      <!-- Forevector: the review tabs' bodies, built while they show. -->
      <TabsContent
        value="changes"
        class="flex min-h-0 flex-1 flex-col"
        :hidden="panelTab !== 'changes'"
      >
        <PanelChanges v-if="panelTab === 'changes'" :changes="changesView" />
      </TabsContent>
      <TabsContent
        value="reviews"
        class="flex min-h-0 flex-1 flex-col"
        :hidden="panelTab !== 'reviews'"
      >
        <PanelReviews v-if="panelTab === 'reviews'" :review="reviewPanel" />
      </TabsContent>
      <TabsContent
        value="checks"
        class="flex min-h-0 flex-1 flex-col"
        :hidden="panelTab !== 'checks'"
      >
        <PanelChecks
          v-if="panelTab === 'checks'"
          :review="reviewPanel"
          :branch-name="reviewPanel.branch.value?.name ?? null"
          @open-changes="activeTab = 'changes'"
          @open-reviews="activeTab = 'reviews'"
        />
      </TabsContent>

      <!-- Forevector: Dev Mode's Inspect, mounted while it shows; the code moved to its own tab. -->
      <TabsContent value="code" class="flex min-h-0 flex-1 flex-col" :hidden="panelTab !== 'code'">
        <InspectPanel v-if="panelTab === 'code'" />
      </TabsContent>

      <TabsContent
        :value="DEV_CODE_TAB"
        class="flex min-h-0 flex-1 flex-col"
        :force-mount="true"
        :hidden="panelTab !== DEV_CODE_TAB"
      >
        <CodePanel :active="panelTab === DEV_CODE_TAB" />
      </TabsContent>
    </TabsRoot>
    <!-- Forevector: the review's actions at the sidebar's foot, on the tabs that read a review
         (reviews/header.ts, footerActions); the header above says where things stand. -->
    <PanelFooter v-if="!commenting && !history" :review="reviewPanel" :tab="panelTab" />
  </aside>
</template>
