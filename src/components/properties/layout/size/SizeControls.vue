<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { usePosition } from '@open-pencil/vue/controls/position'
import { useMessages } from '@open-pencil/vue/i18n'
import { useLayoutControlsContext } from '@open-pencil/vue/primitives/LayoutControls'

import SizeAxisField from '@/components/properties/layout/size/SizeAxisField.vue'
import SizeLimitField from '@/components/properties/layout/size/SizeLimitField.vue'
import type { SizeLimitItem } from '@/components/properties/layout/size/types'
import IconButton from '@/components/ui/button/IconButton.vue'
import PanelGrid from '@/components/ui/panel/PanelGrid.vue'
import joinedTheme from '@/theme/forevector/joined'

const ctx = useLayoutControlsContext()
const panels = useMessages('panels')
const position = usePosition()
const joined = tv(joinedTheme)

const sizeLimits = computed<SizeLimitItem[]>(() => [
  {
    prop: 'minWidth',
    icon: panels.value.minWidthShort,
    label: panels.value.minWidthShort,
    setLabel: panels.value.setToCurrentWidth,
    removeLabel: panels.value.removeMinWidth
  },
  {
    prop: 'maxWidth',
    icon: panels.value.maxWidthShort,
    label: panels.value.maxWidthShort,
    setLabel: panels.value.setToCurrentWidth,
    removeLabel: panels.value.removeMaxWidth
  },
  {
    prop: 'minHeight',
    icon: panels.value.minHeightShort,
    label: panels.value.minHeightShort,
    setLabel: panels.value.setToCurrentHeight,
    removeLabel: panels.value.removeMinHeight
  },
  {
    prop: 'maxHeight',
    icon: panels.value.maxHeightShort,
    label: panels.value.maxHeightShort,
    setLabel: panels.value.setToCurrentHeight,
    removeLabel: panels.value.removeMaxHeight
  }
])

const visibleSizeLimits = computed(() =>
  sizeLimits.value.filter((item) => ctx.node[item.prop] != null)
)
</script>

<template>
  <!-- Forevector: W and H take two of the measured three columns; the third is one joined group of
  the aspect lock and the flips (they were the rotation row ends before). -->
  <PanelGrid :columns="3">
    <SizeAxisField axis="width" icon="W" :label="panels.width" />
    <SizeAxisField axis="height" icon="H" :label="panels.height" />
    <div
      v-if="ctx.aspectRatioLockable || position.rotates.value"
      role="group"
      dir="ltr"
      :class="joined().root()"
    >
      <IconButton
        v-if="ctx.aspectRatioLockable"
        :label="panels.lockAspectRatio"
        size="xs"
        toggle
        :active="ctx.aspectRatioLocked"
        data-test-id="aspect-ratio-lock"
        :class="joined({ on: ctx.aspectRatioLocked }).cell()"
        @click="ctx.toggleAspectRatioLock"
      >
        <icon-lucide-proportions class="size-3" />
      </IconButton>
      <template v-if="position.rotates.value">
        <IconButton
          :label="panels.flipHorizontal"
          size="xs"
          :class="joined().cell()"
          @click="position.flip('horizontal')"
        >
          <icon-lucide-flip-horizontal-2 class="size-3" />
        </IconButton>
        <IconButton
          :label="panels.flipVertical"
          size="xs"
          :class="joined().cell()"
          @click="position.flip('vertical')"
        >
          <icon-lucide-flip-vertical-2 class="size-3" />
        </IconButton>
      </template>
    </div>
  </PanelGrid>

  <PanelGrid v-if="visibleSizeLimits.length" :columns="2">
    <SizeLimitField v-for="item in visibleSizeLimits" :key="item.prop" :item="item" />
  </PanelGrid>
</template>
