<script setup lang="ts">
/**
 * The artboard canvas's toolbelt, built from OpenPencil's own toolbar parts (its theme, buttons,
 * menus, icons and labels), so it looks and works as the editor's does: Move, Hand and Scale;
 * Frame, Section and Slice; the shapes; Pen and Pencil; Text; the sticky note; Comment; then
 * Ask agent.
 */
import { ToolbarRoot } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, reactive, watch, type Component } from 'vue'
import IconSlice from '~icons/lucide/slice'

import { toolTip } from '@/app/editor/toolbar/shortcuts'
import { readOnly, tool } from '@/app/forevector/canvas/state'
import {
  CANVAS_TOOLS,
  canvasShortcutLabels,
  groupActive,
  groupTool,
  type CanvasTool,
  type CanvasToolGroup
} from '@/app/forevector/canvas/tools'
import { fvMessages } from '@/app/forevector/messages'
import { toolIcons } from '@/components/icons'
import { useToolLabels } from '@/components/toolbar/labels'
import ToolButton from '@/components/toolbar/ToolButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import toolbarTheme from '@/theme/toolbar'

import CanvasToolFlyout from './CanvasToolFlyout.vue'

const emit = defineEmits<{ ask: [] }>()

const styles = tv(toolbarTheme)({ side: 'bottom', align: 'center' })
const coreLabels = useToolLabels()
const labels = computed<Record<CanvasTool, string>>(() => ({
  ...coreLabels.value,
  SLICE: fvMessages.slice
}))
const icons: Readonly<Record<CanvasTool, Component>> = { ...toolIcons, SLICE: IconSlice }
const shortcuts = canvasShortcutLabels()

/** The tool each flyout shows when another is in use: the one last picked from it. */
const picked = reactive(new Map<CanvasTool, CanvasTool>())
watch(
  tool,
  (current) => {
    for (const group of CANVAS_TOOLS) {
      if (group.flyout?.includes(current)) picked.set(group.key, current)
    }
  },
  { immediate: true }
)

/** Someone who may only view moves around and comments, as on Figma's view-only toolbar. */
const VIEWING = new Set<CanvasTool>(['SELECT', 'COMMENT'])
const groups = computed(() =>
  readOnly.value ? CANVAS_TOOLS.filter((group) => VIEWING.has(group.key)) : CANVAS_TOOLS
)

function shown(group: CanvasToolGroup): CanvasTool {
  return groupTool(group, tool.value, picked)
}
</script>

<template>
  <div data-canvas-obstacle data-orientation="horizontal" :class="styles.dock()">
    <ToolbarRoot :class="styles.bar()" orientation="horizontal" :aria-label="fvMessages.tools">
      <template v-for="group in groups" :key="group.key">
        <Tip side="top" :label="toolTip(labels[shown(group)], shortcuts[shown(group)])">
          <CanvasToolFlyout
            v-if="group.flyout"
            :group="group"
            :shown="shown(group)"
            :active="groupActive(group, tool)"
            :icons="icons"
            :labels="labels"
            :shortcuts="shortcuts"
            @select="(next) => (tool = next)"
          />
          <ToolButton
            v-else
            :icon="icons[group.key]"
            :label="labels[group.key]"
            :active="groupActive(group, tool)"
            @click="tool = group.key"
          />
        </Tip>
      </template>
      <template v-if="!readOnly">
        <span class="h-5 w-px bg-white/10" />
        <button
          type="button"
          class="h-8 rounded-[0.4375rem] bg-white/[0.12] px-2.5 text-[0.78125rem] text-white/90 hover:bg-white/20"
          @click="emit('ask')"
        >
          {{ fvMessages.askAgent }}
        </button>
      </template>
    </ToolbarRoot>
  </div>
</template>
