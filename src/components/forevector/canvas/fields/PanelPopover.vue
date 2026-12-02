<script setup lang="ts">
/**
 * A popover the canvas panel opens from one of its fields: fixed to the window so the panel's
 * scrolling never clips it, below the field or above it where the window has no room.
 */
import { onClickOutside, useEventListener } from '@vueuse/core'
import { nextTick, shallowRef, toRef, useTemplateRef, watch } from 'vue'

const {
  anchor,
  width = 0,
  place = 'auto'
} = defineProps<{
  anchor: HTMLElement | null
  width?: number
  place?: 'auto' | 'above'
}>()
const open = defineModel<boolean>('open', { required: true })

const panel = useTemplateRef<HTMLElement>('panel')
const position = shallowRef({ left: 0, top: 0, width: 0 })

function place_() {
  if (!anchor) return
  const box = anchor.getBoundingClientRect()
  const height = panel.value?.offsetHeight ?? 280
  const panelWidth = Math.max(width, box.width)
  const below = box.bottom + 4
  const top =
    place === 'above' || below + height > window.innerHeight - 8
      ? Math.max(8, box.top - 4 - height)
      : below
  const left = Math.min(box.right - panelWidth, window.innerWidth - panelWidth - 8)
  position.value = { left: Math.max(8, left), top, width: panelWidth }
}

watch(open, async (isOpen) => {
  if (!isOpen) return
  place_()
  await nextTick()
  place_()
})

onClickOutside(panel, () => (open.value = false), { ignore: [toRef(() => anchor)] })
useEventListener(
  window,
  'keydown',
  (event: KeyboardEvent) => {
    if (open.value && event.key === 'Escape') {
      event.stopPropagation()
      open.value = false
    }
  },
  { capture: true }
)
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      ref="panel"
      class="fv-canvas-ui fixed z-50 rounded-[0.5rem] border border-white/10 bg-[#2a2a2a] py-1 text-[0.75rem] text-white/90 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
      :style="{
        left: `${position.left}px`,
        top: `${position.top}px`,
        width: `${position.width}px`
      }"
    >
      <slot />
    </div>
  </Teleport>
</template>
