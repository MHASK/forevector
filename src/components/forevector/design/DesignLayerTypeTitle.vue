<script setup lang="ts">
/**
 * The selection header's title, as Figma UI3's: the layer's kind ("Rectangle"), not its name. A
 * frame, group or section reads "Frame ▾", whose menu switches between the three in place and, for
 * a frame, lists the device and paper sizes it can take, as Figma keeps its presets there
 * (research/figma-design-panel.md at the Forevector root).
 */
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from 'reka-ui'
import { computed } from 'vue'

import { layerTypeOptions, type LayerType } from '@open-pencil/core'
import type { SceneNode } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { FRAME_RESIZE_PRESET_CATEGORIES, type FramePreset } from '@/app/editor/frame-presets'
import { fvMessages } from '@/app/forevector/messages'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'

const { node, presets = false } = defineProps<{
  node: SceneNode
  /** Whether the menu offers the frame's preset sizes: a frame, but not an icon's glyph. */
  presets?: boolean
}>()

const store = useEditorStore()
const panels = useMessages('panels')
const tools = useMessages('tools')

const SWITCHES = new Set(['FRAME', 'GROUP', 'SECTION'])
const switches = computed(() => SWITCHES.has(node.type))
const title = computed(() => fvMessages.design.types[node.type] ?? node.name)

const types = computed(() => [
  { type: 'SECTION' as const, label: tools.value.section },
  { type: 'FRAME' as const, label: panels.value.frame },
  { type: 'GROUP' as const, label: panels.value.group }
])
// Read when the menu renders, so it reflects where the layer sits now.
const disabled = (type: LayerType) => !layerTypeOptions(store.graph, node)[type]

function resize(preset: FramePreset) {
  store.resizeFrameToPreset(node.id, preset)
}

const menuCls = useMenuUI({ content: 'min-w-56', item: 'ps-1 gap-1' })
// Aura's property menu button (`.ui-tasks-property-trigger` on an extra-small ghost `.ui-button`):
// 24px, padded 8 and pulled 8 back so the word lines up, 6 to a 16px chevron in the muted colour,
// radius 4, the hover lift.
const trigger =
  '-ms-2 flex h-6 max-w-full min-w-0 cursor-default items-center gap-1.5 rounded px-2 text-start hover:bg-hover data-[state=open]:bg-hover'
</script>

<template>
  <AppDropdownMenuRoot v-if="switches">
    <DropdownMenuTrigger
      :class="trigger"
      data-test-id="fv-layer-type"
      :aria-label="panels.layerType"
    >
      <span class="truncate">{{ title }}</span>
      <icon-lucide-chevron-down class="size-4 shrink-0 text-muted" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent align="start" side="bottom" :side-offset="4" :class="menuCls.content">
        <MenuScrollArea>
          <DropdownMenuItem
            v-for="item in types"
            :key="item.type"
            :class="menuCls.item"
            :disabled="disabled(item.type)"
            @select="item.type !== node.type && store.convertLayerType(node.id, item.type)"
          >
            <span class="flex size-4 shrink-0 items-center justify-center">
              <icon-lucide-check v-if="item.type === node.type" class="size-3.5" />
            </span>
            <span class="flex-1">{{ item.label }}</span>
          </DropdownMenuItem>
          <template v-if="presets">
            <template v-for="category in FRAME_RESIZE_PRESET_CATEGORIES" :key="category.id">
              <DropdownMenuSeparator :class="menuCls.separator" />
              <DropdownMenuItem
                v-for="preset in category.presets"
                :key="preset.id"
                :class="menuCls.item"
                :data-preset="preset.id"
                @select="resize(preset)"
              >
                <span class="size-4 shrink-0" />
                <span class="min-w-0 flex-1 truncate">{{ preset.name }}</span>
                <span class="ms-4 shrink-0 text-muted tabular-nums"
                  >{{ preset.width }}×{{ preset.height }}</span
                >
              </DropdownMenuItem>
            </template>
          </template>
        </MenuScrollArea>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
  <span v-else class="truncate" data-test-id="fv-layer-type">{{ title }}</span>
</template>
