<script setup lang="ts">
import { tv } from 'tailwind-variants'

import { useMessages } from '@open-pencil/vue/i18n'

import AppButton from '@/components/ui/button/AppButton.vue'
import { notFoundTheme } from '@/theme/forevector/not-found'

const { detail } = defineProps<{ detail?: string }>()
const emit = defineEmits<{ home: [] }>()
const files = useMessages('files')
const ui = tv(notFoundTheme)()
</script>

<template>
  <div :class="ui.root()" data-test-id="lost-page" role="status">
    <h2 :class="ui.heading()">{{ files.lostPageTitle }}</h2>
    <p v-if="detail" :class="ui.detail()">{{ detail }}</p>
    <AppButton
      :class="ui.action()"
      variant="outline"
      size="md"
      data-test-id="lost-page-home"
      @click="emit('home')"
    >
      {{ files.onboardingGoHome }}
    </AppButton>
  </div>
</template>
