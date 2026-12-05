<script setup lang="ts">
import { ToastClose, ToastDescription, ToastRoot, ToastTitle } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import SeverityIcon from '@/components/ui/feedback/SeverityIcon.vue'
import updateToastTheme from '@/theme/forevector/update-toast'
import { motionStyles } from '@/theme/motion/styles'

const {
  tone = 'plain',
  title,
  description,
  closeLabel,
  duration = 0,
  clamp = false
} = defineProps<{
  tone?: 'plain' | 'loading' | 'success' | 'warning' | 'error'
  title: string
  description?: string
  closeLabel?: string
  duration?: number
  clamp?: boolean
}>()

const emit = defineEmits<{ close: [] }>()

const updateToast = tv(updateToastTheme)
const styles = computed(() => {
  const theme = updateToast({ lead: tone === 'plain' ? 'none' : 'icon', clamp })
  return {
    root: theme.root(),
    icon: theme.icon(),
    spinner: theme.icon({ class: [theme.spinner(), motionStyles.spinner] }),
    content: theme.content(),
    title: theme.title(),
    description: theme.description(),
    actions: theme.actions(),
    close: theme.close()
  }
})

function onOpen(open: boolean) {
  if (!open) emit('close')
}

function keepOpen(event: KeyboardEvent) {
  event.preventDefault()
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
}
</script>

<template>
  <ToastRoot
    data-slot="update-toast"
    :data-tone="tone"
    :open="true"
    :duration="duration"
    :class="styles.root"
    @update:open="onOpen"
    @escape-key-down="keepOpen"
  >
    <icon-lucide-loader-2 v-if="tone === 'loading'" :class="styles.spinner" aria-hidden="true" />
    <icon-lucide-circle-check
      v-else-if="tone === 'success'"
      :class="styles.icon"
      aria-hidden="true"
    />
    <SeverityIcon
      v-else-if="tone === 'warning' || tone === 'error'"
      :severity="tone"
      :class="styles.icon"
    />
    <div :class="styles.content" data-slot="update-toast-content">
      <ToastTitle :class="styles.title">{{ title }}</ToastTitle>
      <ToastDescription v-if="description" :class="styles.description">
        {{ description }}
      </ToastDescription>
      <slot />
    </div>
    <div v-if="$slots.actions" :class="styles.actions">
      <slot name="actions" />
    </div>
    <ToastClose v-if="closeLabel" :class="styles.close" :aria-label="closeLabel">
      <icon-lucide-x aria-hidden="true" />
    </ToastClose>
  </ToastRoot>
</template>
