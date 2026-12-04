<script setup lang="ts">
import { AvatarFallback, AvatarImage, AvatarRoot } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { monogram } from '@/app/forevector/work/monogram'
import type { ComponentUI } from '@/components/ui/types'
import workAvatarTheme from '@/theme/forevector/work/avatar'

/**
 * Forevector: a person, Aura's avatar (aura-shell `components/ui/avatar.tsx`, `.ui-avatar*`): their
 * picture, or their monogram until it loads or where they have none. `stack` and `dense` are its
 * sizes in an assignee stack (`WorkAssigneeStack`).
 */
const {
  name,
  image = null,
  size = 'default',
  ui
} = defineProps<{
  name: string
  image?: string | null
  size?: 'default' | 'stack' | 'dense'
  ui?: ComponentUI<typeof workAvatarTheme>
}>()

const theme = tv(workAvatarTheme)
const styles = computed(() => {
  const slots = theme({ size })
  return {
    root: slots.root({ class: ui?.root }),
    image: slots.image({ class: ui?.image }),
    fallback: slots.fallback({ class: ui?.fallback })
  }
})
</script>

<template>
  <AvatarRoot :class="styles.root">
    <AvatarImage v-if="image" :src="image" alt="" :class="styles.image" />
    <AvatarFallback :class="styles.fallback">{{ monogram(name) }}</AvatarFallback>
  </AvatarRoot>
</template>
