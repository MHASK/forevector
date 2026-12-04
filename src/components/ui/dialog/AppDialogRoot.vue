<script setup lang="ts">
import {
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  type PointerDownOutsideEvent
} from 'reka-ui'
import { computed, provide } from 'vue'

import { useOverlayOpen } from '@open-pencil/vue/lifecycle/overlays'

import { appButtonSizeKey } from '@/components/ui/button/button'
import { useDialogUI, type DialogUI, type DialogVariants } from '@/components/ui/dialog/ui'
import { appInputSizeKey } from '@/components/ui/input/input'
import { appSelectSizeKey } from '@/components/ui/select/select'

defineOptions({ inheritAttrs: false })

const {
  size = 'md',
  height = 'auto',
  placement = 'center',
  ui
} = defineProps<{
  size?: DialogVariants['size']
  height?: DialogVariants['height']
  /** Forevector: short dialogs sit centred and growing ones hang 10% from the top. */
  placement?: DialogVariants['placement']
  ui?: DialogUI
}>()

const emit = defineEmits<{
  openAutoFocus: [event: Event]
  escapeKeyDown: [event: KeyboardEvent]
  pointerDownOutside: [event: Event]
  interactOutside: [event: Event]
}>()

const open = defineModel<boolean>('open', { default: false })
useOverlayOpen(open)
// Forevector: Aura's dialog buttons, fields and select triggers are its default 32px control.
provide(appButtonSizeKey, 'md')
provide(appInputSizeKey, 'md')
provide(appSelectSizeKey, 'md')
const cls = computed(() => useDialogUI(ui, { size, height, placement }))

// A press on a window drag region, such as the title-bar row while the tab bar is the title bar,
// moves the window rather than leaving the dialog. Remove once Reka exports
// `DismissableLayerBranch` (https://github.com/unovue/reka-ui/issues/3455) and the strip in
// `TitleBarDragStrip.vue` is wrapped in it.
function onPointerDownOutside(event: PointerDownOutsideEvent) {
  const target = event.detail.originalEvent.target
  if (target instanceof Element && target.closest('[data-tauri-drag-region]'))
    event.preventDefault()
  emit('pointerDownOutside', event)
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay data-slot="dialog-overlay" :class="cls.overlay" />
      <DialogContent
        v-bind="$attrs"
        data-slot="dialog-content"
        :class="cls.content"
        @open-auto-focus="emit('openAutoFocus', $event)"
        @escape-key-down="emit('escapeKeyDown', $event)"
        @pointer-down-outside="onPointerDownOutside"
        @interact-outside="emit('interactOutside', $event)"
      >
        <slot />
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
