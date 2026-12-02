<script setup lang="ts">
import { AlertDialogContent, AlertDialogOverlay, AlertDialogPortal, AlertDialogRoot } from 'reka-ui'
import { computed, provide } from 'vue'

import { useOverlayOpen } from '@open-pencil/vue/lifecycle/overlays'

import { appButtonSizeKey } from '@/components/ui/button/button'
import { useDialogUI, type DialogUI, type DialogVariants } from '@/components/ui/dialog/ui'

defineOptions({ inheritAttrs: false })

const {
  size = 'sm',
  height = 'auto',
  placement = 'center',
  ui
} = defineProps<{
  size?: DialogVariants['size']
  height?: DialogVariants['height']
  /** Forevector: Figma centres short dialogs and hangs growing ones 10% from the top. */
  placement?: DialogVariants['placement']
  ui?: DialogUI
}>()

const emit = defineEmits<{
  escapeKeyDown: [event: KeyboardEvent]
  overlayClick: [event: MouseEvent]
}>()

const open = defineModel<boolean>('open', { default: false })
useOverlayOpen(open)
// Forevector: Figma's dialog buttons are 24px.
provide(appButtonSizeKey, 'xs')
const cls = computed(() => useDialogUI(ui, { size, height, placement }))
</script>

<template>
  <AlertDialogRoot :open="open" @update:open="open = $event">
    <AlertDialogPortal>
      <AlertDialogOverlay
        data-slot="alert-dialog-overlay"
        :class="cls.overlay"
        @click="emit('overlayClick', $event)"
      />
      <AlertDialogContent
        v-bind="$attrs"
        data-slot="alert-dialog-content"
        :class="cls.content"
        @escape-key-down="emit('escapeKeyDown', $event)"
      >
        <slot />
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>
