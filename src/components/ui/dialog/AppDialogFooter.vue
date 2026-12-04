<script setup lang="ts">
import { inject, provide } from 'vue'

import { appButtonVariantKey } from '@/components/ui/button/button'
import { appAlertDialogKey, useDialogUI, type DialogUI } from '@/components/ui/dialog/ui'

const { ui } = defineProps<{ ui?: DialogUI }>()
const cls = useDialogUI(ui)
// Forevector: a footer's buttons that are not the main action are ghost buttons, as Cancel is in
// the dialog footers of Aura, and outlined in an alert dialog, as its AlertDialogCancel is.
provide(appButtonVariantKey, inject(appAlertDialogKey, false) ? 'outline' : 'ghost')
</script>

<template>
  <footer data-slot="dialog-footer" :class="cls.footer">
    <div v-if="$slots.start" data-slot="dialog-footer-start" :class="cls.footerStart">
      <slot name="start" />
    </div>
    <slot />
  </footer>
</template>
