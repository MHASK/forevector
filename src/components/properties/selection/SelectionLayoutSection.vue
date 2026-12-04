<script setup lang="ts">
import { tv } from 'tailwind-variants'

import { useSelectionLayout } from '@open-pencil/vue/controls/selection-layout'
import {
  editorCommandMetadata,
  formatShortcut,
  useEditorCommands
} from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'
import { PositionControlsRoot } from '@open-pencil/vue/primitives/PositionControls'

import { useLayoutRows } from '@/app/forevector/design/use-layout-rows'
import LayoutAlignBar from '@/components/forevector/design/layout/LayoutAlignBar.vue'
import LayoutConstraintsBlock from '@/components/forevector/design/layout/LayoutConstraintsBlock.vue'
import LayoutPositioningRow from '@/components/forevector/design/layout/LayoutPositioningRow.vue'
import LayoutPositionRow from '@/components/forevector/design/layout/LayoutPositionRow.vue'
import PanelReveal from '@/components/forevector/design/PanelReveal.vue'
import NumberField from '@/components/inputs/NumberField.vue'
import ClipContentControl from '@/components/properties/layout/ClipContentControl.vue'
import LayoutFlowControl from '@/components/properties/layout/LayoutFlowControl.vue'
import TextResizingControl from '@/components/properties/layout/TextResizingControl.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import PanelGrid from '@/components/ui/panel/PanelGrid.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'
import joinedTheme from '@/theme/forevector/joined'
import panelActionTheme from '@/theme/forevector/panel-action'

const layout = useSelectionLayout()
const { getCommand } = useEditorCommands()
const wrapInAutoLayout = getCommand('selection.wrapInAutoLayout')
const shortcut = formatShortcut(editorCommandMetadata('selection.wrapInAutoLayout').shortcut)
const panels = useMessages('panels')
const joined = tv(joinedTheme)
const action = tv(panelActionTheme)()
const rows = useLayoutRows()
</script>

<template>
  <!-- Layout of several selected layers, as in Figma: flow when all can hold an auto layout,
  resizing for the text among them, their sizes, the spacing of a row or column, and clip content
  for those that can clip. -->
  <!-- Forevector: one Layout section for a multiple selection, as for one layer: the alignments in
  the head, then X, Y and the angle, W, H and the flips joined, the spacing between the layers, the
  constraints, the flows, Wrap in auto layout as a full-width button with its shortcut, then the
  Absolute position checkbox when every layer is in an auto layout, and Clip content. -->
  <PanelSection :label="panels.layout" data-test-id="selection-layout">
    <template #actions>
      <LayoutAlignBar />
    </template>

    <LayoutPositionRow />
    <TextResizingControl v-if="layout.textResize.value !== undefined" />

    <PositionControlsRoot v-slot="{ wValue, hValue, rotates, actions }">
      <PanelGrid :columns="3">
        <Tip :label="panels.width">
          <NumberField
            icon="W"
            data-property="width"
            :aria-label="panels.width"
            :model-value="wValue"
            :min="1"
            @update:model-value="actions.updateProp('width', $event)"
            @commit="(v: number, p: number) => actions.commitProp('width', v, p)"
            @cancel="actions.cancelProp('width')"
          />
        </Tip>
        <Tip :label="panels.height">
          <NumberField
            icon="H"
            data-property="height"
            :aria-label="panels.height"
            :model-value="hValue"
            :min="1"
            @update:model-value="actions.updateProp('height', $event)"
            @commit="(v: number, p: number) => actions.commitProp('height', v, p)"
            @cancel="actions.cancelProp('height')"
          />
        </Tip>
        <div v-if="rotates" role="group" dir="ltr" :class="joined().root()">
          <IconButton
            :label="panels.flipHorizontal"
            size="xs"
            :class="joined().cell()"
            @click="actions.flip('horizontal')"
          >
            <icon-lucide-flip-horizontal-2 class="size-3" />
          </IconButton>
          <IconButton
            :label="panels.flipVertical"
            size="xs"
            :class="joined().cell()"
            @click="actions.flip('vertical')"
          >
            <icon-lucide-flip-vertical-2 class="size-3" />
          </IconButton>
        </div>
      </PanelGrid>
    </PositionControlsRoot>

    <PanelGrid v-if="layout.spacingAxis.value" :columns="3">
      <Tip :label="panels.spacing">
        <NumberField
          data-property="selection-spacing"
          :aria-label="panels.spacing"
          :model-value="layout.spacing.value"
          @update:model-value="layout.setSpacing($event)"
          @commit="layout.flushSpacing()"
        >
          <template #icon>
            <icon-lucide-move-horizontal
              v-if="layout.spacingAxis.value === 'horizontal'"
              class="size-3"
            />
            <icon-lucide-move-vertical v-else class="size-3" />
          </template>
        </NumberField>
      </Tip>
    </PanelGrid>

    <LayoutConstraintsBlock />

    <LayoutFlowControl v-if="layout.layoutMode.value !== undefined" />
    <button
      v-if="wrapInAutoLayout.enabled.value"
      type="button"
      :class="action.root()"
      :aria-label="panels.wrapInAutoLayout"
      aria-keyshortcuts="Shift+A"
      data-test-id="layout-wrap-in-auto-layout"
      @click="wrapInAutoLayout.run()"
    >
      <span :class="action.label()">{{ panels.wrapInAutoLayout }}</span>
      <span :class="action.shortcut()">{{ shortcut }}</span>
    </button>

    <PanelReveal :show="!!rows?.positioning">
      <LayoutPositioningRow :align-self="rows?.alignSelf ?? null" />
    </PanelReveal>

    <ClipContentControl v-if="layout.clipsContent.value !== undefined" />
  </PanelSection>
</template>
