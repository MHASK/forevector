<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { HoverCardRoot } from 'reka-ui'
import { computed, ref } from 'vue'

import { useOverlayOpen, type OverlayKind } from '@open-pencil/vue/lifecycle/overlays'

// Reka's hover card root, as `AppPopoverRoot` wraps the popover's. Like Reka's root, an `open` the
// parent passes decides, and without one the card keeps its own, from `defaultOpen`; its other
// props, such as `openDelay`, fall through as given. A hover card takes no focus, so it counts as
// an open overlay only with `holdsKeys`. As Aura's `useHoverCardDismiss` (aura-shell
// `components/ui/hover-card.tsx:34-75`), it closes on a scroll outside it and when the window
// loses focus or is hidden, which the pointer leaving never says.
const {
  open = undefined,
  defaultOpen = false,
  overlayKind = 'overlay',
  holdsKeys = false
} = defineProps<{
  open?: boolean
  defaultOpen?: boolean
  overlayKind?: OverlayKind
  holdsKeys?: boolean
}>()
const emit = defineEmits<{ 'update:open': [open: boolean] }>()
const ownOpen = ref(defaultOpen)
const shown = computed(() => open ?? ownOpen.value)
useOverlayOpen(() => holdsKeys && shown.value, overlayKind)

function updateOpen(value: boolean) {
  ownOpen.value = value
  emit('update:open', value)
}
function close(event?: Event) {
  if (!shown.value) return
  const target = event?.target
  if (target instanceof Element && target.closest('[data-hover-card]')) return
  updateOpen(false)
}
useEventListener(window, 'scroll', close, { capture: true, passive: true })
useEventListener(window, 'blur', () => close())
useEventListener(document, 'visibilitychange', () => close())
</script>

<template>
  <HoverCardRoot :open="shown" @update:open="updateOpen">
    <template #default="slotProps">
      <slot v-bind="slotProps" />
    </template>
  </HoverCardRoot>
</template>
