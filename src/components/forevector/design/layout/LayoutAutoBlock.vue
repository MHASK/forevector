<script setup lang="ts">
import { tv } from 'tailwind-variants'

import {
  editorCommandMetadata,
  formatShortcut,
  useEditorCommands
} from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'
import { useLayoutControlsContext } from '@open-pencil/vue/primitives/LayoutControls'

import { useLayoutRows } from '@/app/forevector/design/use-layout-rows'
import PanelReveal from '@/components/forevector/design/PanelReveal.vue'
import FlexControls from '@/components/properties/layout/flex/FlexControls.vue'
import GridControls from '@/components/properties/layout/grid/GridControls.vue'
import LayoutFlowControl from '@/components/properties/layout/LayoutFlowControl.vue'
import LayoutWrapToggle from '@/components/properties/layout/LayoutWrapToggle.vue'
import PaddingControls from '@/components/properties/layout/padding/PaddingControls.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import panelActionTheme from '@/theme/forevector/panel-action'

const ctx = useLayoutControlsContext()
const panels = useMessages('panels')
const { getCommand } = useEditorCommands()
const wrap = getCommand('selection.wrapInAutoLayout')
const shortcut = formatShortcut(editorCommandMetadata('selection.wrapInAutoLayout').shortcut)
const action = tv(panelActionTheme)()
const rows = useLayoutRows()

function setAutoLayout(on: boolean) {
  ctx.editor.setLayoutMode(ctx.node.id, on ? 'VERTICAL' : 'NONE')
}
</script>

<template>
  <!-- Forevector: the auto layout part of the Layout section. With auto layout on, a 24px sub-head
  names it with a remove button, then come the flows and the flex or grid block. Without it, a
  frame offers the full-width Add auto layout button, and any other layer offers Wrap in auto
  layout, both with their Shift+A shortcut. Clip content follows in the Layout section, after the
  Absolute position row, as the reference orders them. Each part shows only while it applies
  (`layoutRows`) and eases in and out as auto layout is added or removed. -->
  <PanelReveal :show="!!rows?.autoLayout" focus-to="[data-test-id=layout-add-auto-layout]">
    <div class="flex h-6 min-w-0 items-center justify-between" data-slot="auto-layout-head">
      <span role="heading" aria-level="4" class="truncate text-xs font-medium text-gray-1">
        {{ rows?.autoLayout === 'GRID' ? panels.layoutGrid : panels.autoLayout }}
      </span>
      <IconButton
        :label="panels.removeAutoLayout"
        size="xs"
        class="size-6 rounded-md"
        data-test-id="layout-remove-auto-layout"
        @click="setAutoLayout(false)"
      >
        <icon-lucide-minus class="size-3.5" />
      </IconButton>
    </div>
    <LayoutFlowControl>
      <LayoutWrapToggle v-if="rows?.flexWrap" />
    </LayoutFlowControl>
    <FlexControls v-if="rows?.autoLayout === 'FLEX'" />
    <template v-if="rows?.autoLayout === 'GRID'">
      <GridControls />
      <PaddingControls />
    </template>
  </PanelReveal>
  <PanelReveal
    :show="!rows?.autoLayout && (!!rows?.addAutoLayout || wrap.enabled.value)"
    focus-to="[data-test-id=layout-remove-auto-layout]"
  >
    <button
      v-if="rows?.addAutoLayout"
      type="button"
      :class="action.root()"
      :aria-label="panels.addAutoLayout"
      aria-keyshortcuts="Shift+A"
      data-test-id="layout-add-auto-layout"
      @click="setAutoLayout(true)"
    >
      <span :class="action.label()">{{ panels.addAutoLayout }}</span>
      <span :class="action.shortcut()">{{ shortcut }}</span>
    </button>
    <button
      v-else
      type="button"
      :class="action.root()"
      :aria-label="panels.wrapInAutoLayout"
      aria-keyshortcuts="Shift+A"
      data-test-id="layout-wrap-in-auto-layout"
      @click="wrap.run()"
    >
      <span :class="action.label()">{{ panels.wrapInAutoLayout }}</span>
      <span :class="action.shortcut()">{{ shortcut }}</span>
    </button>
  </PanelReveal>
</template>
