<script setup lang="ts">
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, watchEffect } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'
import { useMessages } from '@open-pencil/vue/i18n'

import { useAIChat } from '@/app/ai/chat/use'
import { isVersionHistoryOpen } from '@/app/cloud/integration'
import { useEditorStore } from '@/app/editor/active-store'
import { fvMessages } from '@/app/forevector/messages'
import { editorMode } from '@/app/forevector/workspace'
import { CloudVersionHistory } from '@/components/cloud/integration'
// Forevector: Figma UI3's tab pills (research/figma-design-panel.md) in place of upstream's underline.
import propertiesTabsTheme from '@/theme/forevector/properties-tabs'

import CodePanel from './CodePanel.vue'
import CommentsPanel from './comments/CommentsPanel.vue'
import DesignPanel from './DesignPanel.vue'
import ZoomDropdown from './editor/ZoomDropdown.vue'
import AnimatePanel from './slides/animate/AnimatePanel.vue'

const propertiesTabs = tv(propertiesTabsTheme)

const { activeTab } = useAIChat()
const panels = useMessages('panels')
const slideMessages = useMessages('slides')
const store = useEditorStore()

const tabStyles = propertiesTabs()
// Forevector: the toolbelt's mode picks the main tab (Design, or Inspect in Dev Mode), the chat
// lives in the rail's Agents view and design lint in its Checks view, so the panel shows only the
// tabs that belong to the mode.
const devMode = computed(() => editorMode.value === 'dev')
/** The Comment tool turns the sidebar into the comments list, as in Figma; the tabs keep their state. */
const commenting = computed(() => store.state.activeTool === 'COMMENT')
/** Version history takes the sidebar while it is open, for the document and a version alike. */
const history = computed(() => isVersionHistoryOpen(store))

/** Whether the document is a deck, whose slides and layers animate. */
const animates = computed(() => resolveEditorProfile(store.state).filmstrip)
// A design opened on the Animate tab shows Design instead.
watchEffect(() => {
  if (!animates.value && activeTab.value === 'animate') activeTab.value = 'design'
})
</script>

<template>
  <aside
    data-test-id="properties-panel"
    class="flex min-w-0 flex-1 flex-col overflow-hidden border-s border-border bg-panel"
    style="contain: paint layout style"
  >
    <CloudVersionHistory v-if="history" />
    <CommentsPanel v-else-if="commenting" />
    <TabsRoot
      v-show="!commenting && !history"
      v-model="activeTab"
      class="flex min-h-0 flex-1 flex-col"
    >
      <TabsList :class="tabStyles.list()">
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
          v-if="animates && !devMode"
          value="animate"
          data-test-id="properties-tab-animate"
          :class="tabStyles.trigger()"
        >
          <icon-lucide-wand-sparkles :class="tabStyles.icon()" aria-hidden="true" />
          <span :class="tabStyles.label()">{{ slideMessages.animate }}</span>
        </TabsTrigger>
        <ZoomDropdown v-if="activeTab === 'design' || activeTab === 'code'" />
      </TabsList>

      <TabsContent
        value="design"
        class="flex min-h-0 flex-1 flex-col"
        :force-mount="true"
        :hidden="activeTab !== 'design'"
      >
        <DesignPanel />
      </TabsContent>

      <TabsContent
        v-if="animates"
        value="animate"
        class="flex min-h-0 flex-1 flex-col"
        :hidden="activeTab !== 'animate'"
      >
        <AnimatePanel v-if="activeTab === 'animate'" />
      </TabsContent>

      <TabsContent
        value="code"
        class="flex min-h-0 flex-1 flex-col"
        :force-mount="true"
        :hidden="activeTab !== 'code'"
      >
        <CodePanel :active="activeTab === 'code'" />
      </TabsContent>
    </TabsRoot>
  </aside>
</template>
