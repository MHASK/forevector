<script setup lang="ts">
/**
 * Position, as Figma's: aligning the layer in its parent, its X and Y in the parent (fixed by the
 * stack it sits in, unless it is placed absolutely, which the button beside them toggles), and its
 * rotation.
 */
import IconAlignMiddle from '~icons/lucide/align-center-horizontal'
import IconAlignCenter from '~icons/lucide/align-center-vertical'
import IconAlignBottom from '~icons/lucide/align-end-horizontal'
import IconAlignRight from '~icons/lucide/align-end-vertical'
import IconAlignTop from '~icons/lucide/align-start-horizontal'
import IconAlignLeft from '~icons/lucide/align-start-vertical'

import { setPositionMode } from '@/app/forevector/canvas/inspect'
import type { ElementReading } from '@/app/forevector/canvas/read'
import { editElement, setStyle, setStyles } from '@/app/forevector/canvas/state'
import Tip from '@/components/ui/overlay/Tip.vue'

import IconToggle from '../fields/IconToggle.vue'
import PropField from '../fields/PropField.vue'
import PropRow from '../fields/PropRow.vue'
import PropSection from '../fields/PropSection.vue'

type Edge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

const { read } = defineProps<{ read: ElementReading }>()

/** Places the element at an edge or the center of its parent. */
function align(edge: Edge) {
  const horizontal = edge === 'left' || edge === 'center' || edge === 'right'
  if (read.position === 'absolute' || read.position === 'fixed') {
    editElement((element) => {
      const parent = element.offsetParent as HTMLElement | null
      if (!parent) return
      const box = element.getBoundingClientRect()
      const room = horizontal ? parent.clientWidth - box.width : parent.clientHeight - box.height
      const at = { left: 0, top: 0, center: room / 2, middle: room / 2, right: room, bottom: room }
      element.style.setProperty(horizontal ? 'left' : 'top', `${Math.round(at[edge])}px`)
    })
    return
  }
  const crossAxis = horizontal ? !read.parentRow : read.parentRow
  if (read.parentFlex && crossAxis) {
    const map = {
      left: 'flex-start',
      top: 'flex-start',
      center: 'center',
      middle: 'center',
      right: 'flex-end',
      bottom: 'flex-end'
    }
    setStyle('align-self', map[edge])
    return
  }
  const [start, end] = horizontal
    ? ['margin-left', 'margin-right']
    : ['margin-top', 'margin-bottom']
  const values = {
    left: [null, 'auto'],
    top: [null, 'auto'],
    center: ['auto', 'auto'],
    middle: ['auto', 'auto'],
    right: ['auto', null],
    bottom: ['auto', null]
  }[edge]
  setStyles({ [start]: values[0], [end]: values[1] })
}

const GROUPS = [
  [
    { edge: 'left', title: 'Align left', icon: IconAlignLeft },
    { edge: 'center', title: 'Align horizontal centers', icon: IconAlignCenter },
    { edge: 'right', title: 'Align right', icon: IconAlignRight }
  ],
  [
    { edge: 'top', title: 'Align top', icon: IconAlignTop },
    { edge: 'middle', title: 'Align vertical centers', icon: IconAlignMiddle },
    { edge: 'bottom', title: 'Align bottom', icon: IconAlignBottom }
  ]
] as const

/** Moves a placed element to an X or Y in its parent, by the difference from where it is. */
function moveTo(axis: 'x' | 'y', value: string) {
  const target = Number.parseFloat(value)
  if (!Number.isFinite(target)) return
  const delta = target - Number.parseFloat(axis === 'x' ? read.x : read.y)
  const property = axis === 'x' ? 'left' : 'top'
  editElement((element) => {
    const current = Number.parseFloat(getComputedStyle(element)[property]) || 0
    element.style.setProperty(property, `${Math.round((current + delta) * 100) / 100}px`)
  })
}

function toggleAbsolute() {
  editElement((element) =>
    setPositionMode(element, read.position === 'absolute' ? 'inline' : 'absolute')
  )
}

function setRotation(value: string) {
  const degrees = Number.parseFloat(value)
  setStyle('rotate', Number.isFinite(degrees) && degrees !== 0 ? `${degrees}deg` : null)
}
</script>

<template>
  <PropSection label="Position">
    <PropRow label="Alignment">
      <div
        v-for="(group, index) in GROUPS"
        :key="index"
        class="flex h-6 rounded-[0.3125rem] bg-[#383838]"
        role="toolbar"
        :aria-label="index === 0 ? 'Align horizontally' : 'Align vertically'"
      >
        <Tip v-for="button in group" :key="button.edge" :label="button.title">
          <button
            type="button"
            class="grid h-6 min-w-0 flex-1 place-items-center rounded-[0.3125rem] text-white/80 hover:bg-[#444] hover:text-white"
            :aria-label="button.title"
            @click="align(button.edge)"
          >
            <component :is="button.icon" class="size-3.5" />
          </button>
        </Tip>
      </div>
    </PropRow>
    <PropRow label="Position">
      <PropField
        :value="read.x"
        label="X"
        :disabled="read.position === 'inline'"
        @commit="(v) => moveTo('x', v)"
      >
        <template #icon>X</template>
      </PropField>
      <PropField
        :value="read.y"
        label="Y"
        :disabled="read.position === 'inline'"
        @commit="(v) => moveTo('y', v)"
      >
        <template #icon>Y</template>
      </PropField>
      <IconToggle
        label="Absolute position"
        :pressed="read.position === 'absolute'"
        @click="toggleAbsolute"
      >
        <icon-lucide-scan class="size-3.5" />
      </IconToggle>
    </PropRow>
    <PropRow label="Rotation">
      <PropField :value="read.rotation" unit="°" label="Rotation" @commit="setRotation">
        <template #icon><icon-lucide-rotate-cw class="size-3" /></template>
      </PropField>
    </PropRow>
  </PropSection>
</template>
