<script setup lang="ts">
import { tv } from 'tailwind-variants'

import { emptyStateTheme } from '@/theme/forevector/character'

/** Forevector: an empty state: a heading, a line of help and its actions. */
defineProps<{ heading: string; detail?: string }>()
const ui = tv(emptyStateTheme)()
</script>

<template>
  <div :class="ui.root()">
    <slot name="drawing" />
    <p :class="ui.heading()">{{ heading }}</p>
    <p v-if="detail" :class="ui.detail()">{{ detail }}</p>
    <div v-if="$slots.default" :class="ui.actions()"><slot /></div>
  </div>
</template>
