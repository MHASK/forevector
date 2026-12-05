<script setup lang="ts">
import { tv } from 'tailwind-variants'

import type { CommentThread } from '@onnich/scene-graph'

import theme from '@/theme/forevector/reviews/editor'

const { thread } = defineProps<{ thread: CommentThread }>()

const ui = tv(theme)()
</script>

<template>
  <div :class="ui.frames()" data-test-id="review-frames">
    <!-- What a review covers: its title, the covered frames' names by default. -->
    <icon-lucide-frame :class="ui.framesIcon()" aria-hidden="true" />
    <span :class="ui.nameText()">{{ thread.review?.title }}</span>
  </div>
</template>
