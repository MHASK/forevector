<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { useTemplateRef } from 'vue'

import type { CommentThread } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import theme from '@/theme/forevector/reviews/editor'

import ReviewHeader from './ReviewHeader.vue'
import ReviewSection from './ReviewSection.vue'

const { thread } = defineProps<{ thread: CommentThread }>()
const emit = defineEmits<{ close: [] }>()

defineSlots<{ menu?(): unknown }>()

const text = useMessages('reviews/editor')
const ui = tv(theme)()
const section = useTemplateRef<{ focus: () => void }>('section')

defineExpose({ focus: () => section.value?.focus() })
</script>

<template>
  <section
    data-slot="comment-thread"
    data-test-id="review-card"
    :data-resolved="thread.resolved || undefined"
    :aria-label="text.reviewOf({ title: thread.review?.title ?? '' })"
    :class="ui.card()"
  >
    <!-- Forevector: a review's card beside its pin, in place of the comment card. -->
    <ReviewHeader @close="emit('close')">
      <template v-if="$slots.menu" #menu><slot name="menu" /></template>
    </ReviewHeader>
    <ReviewSection ref="section" :thread="thread" @cancel="emit('close')" />
  </section>
</template>
