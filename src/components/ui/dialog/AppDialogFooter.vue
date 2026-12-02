<script setup lang="ts">
import { provide } from 'vue'

import { appButtonVariantKey } from '@/components/ui/button/button'
import { useDialogUI, type DialogUI } from '@/components/ui/dialog/ui'

const { ui } = defineProps<{ ui?: DialogUI }>()
const cls = useDialogUI(ui)
// Forevector: Figma's footer buttons that are not the main action are outlined.
provide(appButtonVariantKey, 'outline')
</script>

<template>
  <footer data-slot="dialog-footer" :class="cls.footer">
    <div v-if="$slots.start" data-slot="dialog-footer-start" :class="cls.footerStart">
      <slot name="start" />
    </div>
    <slot />
  </footer>
</template>
