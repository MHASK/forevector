<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { agentAuthorParts } from '@/app/forevector/reviews/view'
import theme from '@/theme/forevector/reviews/editor'

const { author } = defineProps<{ author: string }>()

const ui = tv(theme)()
const parts = computed(() => agentAuthorParts(author))
</script>

<template>
  <span :class="ui.author()">
    <!-- Forevector: an agent's name on its message, with the person it works for after it, quieter. -->
    <span :class="ui.authorName()">{{ parts.name }}</span>
    <span v-if="parts.owner" :class="ui.authorOwner()">· {{ parts.owner }}</span>
  </span>
</template>
