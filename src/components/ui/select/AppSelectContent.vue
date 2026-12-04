<script setup lang="ts">
import {
  injectSelectRootContext,
  SelectContent,
  SelectPortal,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectViewport
} from 'reka-ui'
import { computed, ref, watch } from 'vue'

import { useSelectUI } from '@/components/ui/select/select'
import type { SelectPlacement } from '@/components/ui/select/select'
import type { ComponentUI } from '@/components/ui/types'
import type theme from '@/theme/select/select'

interface AppSelectContentProps {
  /**
   * `over` needs a `SelectValue` in the trigger: Reka lines the chosen row's label up with it.
   * `below` suits triggers that show an icon or a mode instead of the value.
   */
  placement?: SelectPlacement
  align?: 'start' | 'center' | 'end'
  ui?: ComponentUI<typeof theme>
}

const { placement = 'below', align = 'start', ui } = defineProps<AppSelectContentProps>()

const styles = computed(() => useSelectUI({ ...ui, contentVariants: { placement } }))
/**
 * Forevector: the menu is built the first time it opens. Reka builds a closed select's options too,
 * so its value can name the chosen one; ours are named by their triggers, and the design panel's
 * closed selects cost a row of components for each option on every selection.
 */
const select = injectSelectRootContext()
const opened = ref(select.open.value)
watch(
  select.open,
  (open) => {
    if (open) opened.value = true
  },
  { flush: 'sync' }
)
const positioning = computed(() =>
  placement === 'over'
    ? { position: 'item-aligned' as const }
    : { position: 'popper' as const, align, sideOffset: 4, collisionPadding: 8 }
)
</script>

<template>
  <SelectPortal v-if="opened">
    <SelectContent v-bind="positioning" data-surface="menu" :class="styles.content">
      <SelectScrollUpButton :class="styles.scrollButton">
        <icon-lucide-chevron-up class="size-3.5" />
      </SelectScrollUpButton>
      <SelectViewport :class="styles.viewport"><slot /></SelectViewport>
      <SelectScrollDownButton :class="styles.scrollButton">
        <icon-lucide-chevron-down class="size-3.5" />
      </SelectScrollDownButton>
    </SelectContent>
  </SelectPortal>
</template>
