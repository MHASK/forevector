<script setup lang="ts">
import { useEditorCommands } from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'
import { PositionControlsRoot } from '@open-pencil/vue/primitives/PositionControls'

import { useEditorStore } from '@/app/editor/active-store'
import { useLayoutRows } from '@/app/forevector/design/use-layout-rows'
import { resizeSelectionToFit } from '@/app/forevector/editing/shortcuts'
import AlignmentActionsMenu from '@/components/properties/AlignmentActionsMenu.vue'
import IconButton from '@/components/ui/button/IconButton.vue'

const panels = useMessages('panels')
const store = useEditorStore()
const { getCommand } = useEditorCommands()
const canTidy = getCommand('selection.tidyUp').enabled
const canFit = useSceneComputed(() => store.canResizeToFit(store.getSelectedNodes()))
const rows = useLayoutRows()
const editsVertices = useSceneComputed(
  () => (store.state.nodeEditState?.selectedVertexIndices.size ?? 0) >= 2
)

function handleAlign(
  nodeAlign: (axis: 'horizontal' | 'vertical', pos: 'min' | 'center' | 'max') => void,
  axis: 'horizontal' | 'vertical',
  pos: 'min' | 'center' | 'max'
) {
  const editState = store.state.nodeEditState
  if (editState && editState.selectedVertexIndices.size >= 2) {
    store.nodeEditAlignVertices(axis, pos)
  } else {
    nodeAlign(axis, pos)
  }
}
</script>

<template>
  <!-- Forevector: the Layout head's buttons. The six alignments and More actions, while the
  selection can move (an in-flow layer of an auto layout cannot: its Position row holds In flow |
  Absolute and its own alignment instead), then Resize to fit for a frame or group with layers (the
  measured head's fit icon) while More actions is not shown, so the row stays inside the head. -->
  <PositionControlsRoot v-slot="{ active, actions }">
    <template v-if="active">
      <div
        v-if="rows?.align || editsVertices"
        role="toolbar"
        dir="ltr"
        :aria-label="panels.alignment"
        class="flex"
      >
        <IconButton
          :label="panels.alignLeft"
          size="xs"
          @click="handleAlign(actions.align, 'horizontal', 'min')"
        >
          <icon-lucide-align-start-vertical class="size-3.5" />
        </IconButton>
        <IconButton
          :label="panels.alignCenterHorizontally"
          size="xs"
          @click="handleAlign(actions.align, 'horizontal', 'center')"
        >
          <icon-lucide-align-center-vertical class="size-3.5" />
        </IconButton>
        <IconButton
          :label="panels.alignRight"
          size="xs"
          @click="handleAlign(actions.align, 'horizontal', 'max')"
        >
          <icon-lucide-align-end-vertical class="size-3.5" />
        </IconButton>
        <IconButton
          :label="panels.alignTop"
          size="xs"
          @click="handleAlign(actions.align, 'vertical', 'min')"
        >
          <icon-lucide-align-start-horizontal class="size-3.5" />
        </IconButton>
        <IconButton
          :label="panels.alignCenterVertically"
          size="xs"
          @click="handleAlign(actions.align, 'vertical', 'center')"
        >
          <icon-lucide-align-center-horizontal class="size-3.5" />
        </IconButton>
        <IconButton
          :label="panels.alignBottom"
          size="xs"
          @click="handleAlign(actions.align, 'vertical', 'max')"
        >
          <icon-lucide-align-end-horizontal class="size-3.5" />
        </IconButton>
      </div>
      <AlignmentActionsMenu v-if="canTidy" />
    </template>
    <IconButton
      v-if="canFit && !canTidy"
      :label="panels.resizeToFit"
      size="xs"
      data-test-id="layout-resize-to-fit"
      @click="resizeSelectionToFit(store)"
    >
      <icon-lucide-shrink class="size-3.5" />
    </IconButton>
  </PositionControlsRoot>
</template>
