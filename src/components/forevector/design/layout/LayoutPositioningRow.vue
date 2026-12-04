<script setup lang="ts">
import { computed } from 'vue'

import type { LayoutAlignSelf, SceneNode } from '@open-pencil/scene-graph'
import { usePosition } from '@open-pencil/vue/controls/position'
import { useMessages } from '@open-pencil/vue/i18n'

import type { AlignSelfAxis } from '@/app/forevector/design/layout-rows'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppCheckbox from '@/components/ui/toggle/AppCheckbox.vue'

const { alignSelf } = defineProps<{ alignSelf: AlignSelfAxis | null }>()

const position = usePosition()
const panels = useMessages('panels')

type SelfAlign = Extract<LayoutAlignSelf, 'MIN' | 'CENTER' | 'MAX'>

function shared<T>(read: (node: SceneNode) => T): T | null {
  const values = position.nodes.value.map(read)
  const first = values.at(0)
  return first !== undefined && values.every((value) => value === first) ? first : null
}

const positioning = computed(() => shared((node) => node.layoutPositioning))
const selfAlign = computed(() => shared((node) => node.layoutAlignSelf))
const checked = computed(() => {
  if (positioning.value === null) return 'indeterminate'
  return positioning.value === 'ABSOLUTE'
})

const cells = computed(() => {
  const labels =
    alignSelf === 'HORIZONTAL'
      ? [panels.value.alignLeft, panels.value.alignCenterHorizontally, panels.value.alignRight]
      : [panels.value.alignTop, panels.value.alignCenterVertically, panels.value.alignBottom]
  return (['MIN', 'CENTER', 'MAX'] as const).map((value, index) => ({
    value,
    label: labels[index],
    on: selfAlign.value === value
  }))
})

function toggleAbsolute() {
  const next = positioning.value === 'ABSOLUTE' ? 'AUTO' : 'ABSOLUTE'
  position.editor.setLayoutPositioning(position.ids.value, next)
}

function setSelfAlign(value: SelfAlign) {
  const next: LayoutAlignSelf = selfAlign.value === value ? 'AUTO' : value
  const { editor } = position
  editor.undo.runBatch('Align in parent', () => {
    for (const node of position.nodes.value) {
      editor.updateNodeWithUndo(node.id, { layoutAlignSelf: next })
    }
  })
}
</script>

<template>
  <!-- Forevector: the reference's Absolute position row for a layer in an auto layout, a 24px
  checkbox line like Clip content: checked, the layer is absolute; unchecked, it is in flow. While
  in flow, the row's end holds Tomadora's own align-in-parent buttons, 24px icon buttons like the
  head's, along the auto layout's cross axis (a second press hands the alignment back to it). -->
  <div class="flex h-6 min-w-0 items-center justify-between gap-2" data-property="positioning">
    <label class="flex h-6 min-w-0 cursor-pointer items-center gap-2 text-xs text-gray-1">
      <AppCheckbox
        data-test-id="absolute-position-checkbox"
        :ariaLabel="panels.absolutePosition"
        :model-value="checked"
        @update:model-value="toggleAbsolute"
      />
      <span class="truncate">{{ panels.absolutePosition }}</span>
    </label>
    <div
      v-if="alignSelf"
      role="group"
      dir="ltr"
      :aria-label="panels.alignInParent"
      data-property="align-self"
      class="flex shrink-0 items-center"
    >
      <IconButton
        v-for="cell in cells"
        :key="cell.value"
        :label="cell.label"
        size="xs"
        toggle
        :active="cell.on"
        class="size-6 rounded-md"
        @click="setSelfAlign(cell.value)"
      >
        <template v-if="alignSelf === 'HORIZONTAL'">
          <icon-lucide-align-start-vertical v-if="cell.value === 'MIN'" class="size-3.5" />
          <icon-lucide-align-center-vertical v-else-if="cell.value === 'CENTER'" class="size-3.5" />
          <icon-lucide-align-end-vertical v-else class="size-3.5" />
        </template>
        <template v-else>
          <icon-lucide-align-start-horizontal v-if="cell.value === 'MIN'" class="size-3.5" />
          <icon-lucide-align-center-horizontal
            v-else-if="cell.value === 'CENTER'"
            class="size-3.5"
          />
          <icon-lucide-align-end-horizontal v-else class="size-3.5" />
        </template>
      </IconButton>
    </div>
  </div>
</template>
