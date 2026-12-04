<script setup lang="ts">
import { SplitterGroup, SplitterPanel, SplitterResizeHandle } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { leftPanelView } from '@/app/forevector/workspace'
import ChatPanel from '@/components/chat/ChatPanel.vue'
import EditorStatusLine from '@/components/forevector/character/EditorStatusLine.vue'
import DesignBrandPane from '@/components/forevector/design/DesignBrandPane.vue'
import DesignChecksPane from '@/components/forevector/design/DesignChecksPane.vue'
import DesignPagesSection from '@/components/forevector/design/DesignPagesSection.vue'
import FileHeader from '@/components/forevector/FileHeader.vue'
import NavRail from '@/components/forevector/NavRail.vue'
import LayerSearchPane from '@/components/forevector/search/LayerSearchPane.vue'
import { paneLayerTreeUI, sidebar } from '@/theme/forevector/left-pane'
import splitterTheme from '@/theme/splitter'

import LayerTree from './LayerTree/LayerTree.vue'
import SlidesPanel from './slides/SlidesPanel.vue'

const store = useEditorStore()
const filmstrip = computed(() => resolveEditorProfile(store.state).filmstrip)
const panels = useMessages('panels')
// Forevector: the nav rail picks the view (File, Brand, Checks, Agents), as on /canvas; the
// assets (components) live under Brand. The pane is drawn as Aura's sidebar: its page list
// (PanePages) and layer rows (Aura's file tree) take theme/forevector/left-pane.ts.
const splitterStyles = tv(splitterTheme)({ direction: 'vertical' })
</script>

<template>
  <aside
    data-test-id="layers-panel"
    :class="[sidebar.root, 'flex min-w-0 flex-1 flex-row overflow-hidden']"
    style="contain: paint layout style"
  >
    <NavRail />
    <div class="flex min-w-0 flex-1 flex-col overflow-hidden">
      <FileHeader v-if="leftPanelView === 'file'" />
      <ChatPanel v-if="leftPanelView === 'agents'" />
      <DesignBrandPane v-else-if="leftPanelView === 'brand'" />
      <DesignChecksPane v-else-if="leftPanelView === 'checks'" />
      <SplitterGroup
        v-else-if="filmstrip"
        direction="vertical"
        auto-save-id="slides-layout"
        class="flex-1 overflow-hidden"
      >
        <SplitterPanel
          :default-size="55"
          :min-size="10"
          :max-size="80"
          class="flex flex-col overflow-hidden"
        >
          <SlidesPanel />
        </SplitterPanel>
        <SplitterResizeHandle :class="splitterStyles.handle()">
          <div :class="splitterStyles.divider()" />
        </SplitterResizeHandle>
        <SplitterPanel :default-size="45" :min-size="20" class="flex flex-col overflow-hidden">
          <header data-test-id="layers-header" :class="sidebar.groupHeader">
            <h2 :class="sidebar.groupTitle">{{ panels.layers }}</h2>
          </header>
          <LayerTree data-test-id="layers-tree" :ui="paneLayerTreeUI" />
        </SplitterPanel>
      </SplitterGroup>
      <!-- Forevector: Pages sized to their rows, Layers right under them, as on /canvas. -->
      <template v-else>
        <DesignPagesSection />
        <!-- Forevector: the Layers header with Find and replace, its results over the layers. -->
        <LayerSearchPane>
          <LayerTree data-test-id="layers-tree" :ui="paneLayerTreeUI" />
        </LayerSearchPane>
      </template>
      <!-- Forevector: one quiet row at the foot: who is in the file and whether it is saved. -->
      <EditorStatusLine />
    </div>
  </aside>
</template>
