<script setup lang="ts">
import { tv } from 'tailwind-variants'

import theme from '@/theme/forevector/reviews/editor'

const { list = false } = defineProps<{ list?: boolean }>()

const ui = tv(theme)()
</script>

<template>
  <span :class="list ? ui.listMark() : ui.pinMark()" aria-hidden="true" data-test-id="review-mark">
    <!-- Forevector: the eye that tells a review from a comment, at the corner of its pin's face
         on the canvas, or of its face in the comments list (`list`). -->
    <icon-lucide-eye />
  </span>
</template>
