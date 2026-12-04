<script setup lang="ts">
import { useMessages } from '@open-pencil/vue/i18n'

import CommentCardHeader from '@/components/forevector/comments/CommentCardHeader.vue'

const emit = defineEmits<{ close: [] }>()

defineSlots<{ menu?(): unknown }>()

const text = useMessages('reviews/editor')
</script>

<template>
  <!-- Forevector: a review card's header: the eye and "Review", then the comment card's 32px
       header buttons, the thread's actions and close (forevector/comments). -->
  <CommentCardHeader review @close="emit('close')">
    <template #label>
      <icon-lucide-eye />
      {{ text.review }}
    </template>
    <template v-if="$slots.menu" #menu><slot name="menu" /></template>
  </CommentCardHeader>
</template>
