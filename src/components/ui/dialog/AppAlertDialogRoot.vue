<script setup lang="ts">
import { AlertDialogContent, AlertDialogOverlay, AlertDialogPortal, AlertDialogRoot } from 'reka-ui'
import { computed, provide } from 'vue'

import { useOverlayOpen } from '@open-pencil/vue/lifecycle/overlays'

import { appButtonSizeKey } from '@/components/ui/button/button'
import {
  appAlertDialogKey,
  useDialogUI,
  type DialogUI,
  type DialogVariants
} from '@/components/ui/dialog/ui'
import { appInputSizeKey } from '@/components/ui/input/input'
import { appSelectSizeKey } from '@/components/ui/select/select'

defineOptions({ inheritAttrs: false })

const {
  size = 'sm',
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
  escapeKeyDown: [event: KeyboardEvent]
  overlayClick: [event: MouseEvent]
}>()

const open = defineModel<boolean>('open', { default: false })
useOverlayOpen(open)

// Forevector: Aura's dialog buttons and fields are its default 32px control.
provide(appButtonSizeKey, 'md')
provide(appInputSizeKey, 'md')
provide(appSelectSizeKey, 'md')
provide(appAlertDialogKey, true)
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
