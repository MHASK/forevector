<script setup lang="ts">
import { tv } from 'tailwind-variants'

import type { CommentReviewer } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import theme from '@/theme/forevector/reviews/editor'

const { reviewer, you = false } = defineProps<{
  reviewer: Pick<CommentReviewer, 'kind' | 'name' | 'owner'>
  you?: boolean
}>()

const text = useMessages('reviews/editor')
const ui = tv(theme)()
</script>

<template>
  <span :class="ui.name()">
    <!-- Forevector: a reviewer's name: an agent's with the person it works for after it in
         gray-2, "Codex · Nblessing", and the person reading's with "(you)". -->
    <span :class="ui.nameText()">{{ reviewer.name }}</span>
    <span v-if="reviewer.kind === 'agent' && reviewer.owner" :class="ui.owner()">
      · {{ reviewer.owner }}
    </span>
    <span v-if="you" :class="ui.you()">{{ text.you }}</span>
  </span>
</template>
