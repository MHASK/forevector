<script setup lang="ts">
import { onboarding } from './ui'

/** Forevector: a setup page's title and the line under it (`.ui-cloud-setup-page header`). */
const { title, description } = defineProps<{ title: string; description?: string }>()
const ui = onboarding()
</script>

<template>
  <header>
    <h1 :class="ui.title()">{{ title }}</h1>
    <p v-if="description" :class="ui.description()">{{ description }}</p>
  </header>
</template>
