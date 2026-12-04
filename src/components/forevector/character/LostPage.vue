<script setup lang="ts">
import { tv } from 'tailwind-variants'

import { useMessages } from '@open-pencil/vue/i18n'

import { TORN_STILL, tornFrame } from '@/app/forevector/character/torn'
import AppButton from '@/components/ui/button/AppButton.vue'
import { lostTheme } from '@/theme/forevector/moments'

import AsciiArt from './AsciiArt.vue'

/**
 * Forevector: where a lost address lands: the torn frame, one line, why if it is known, and the
 * way to the files. One of the dino's four places, as a frame falling off the canvas.
 */
const { detail } = defineProps<{ detail?: string }>()
const emit = defineEmits<{ home: [] }>()
const files = useMessages('files')
const ui = tv(lostTheme)()
</script>

<template>
  <div :class="ui.root()" data-test-id="lost-page" role="status">
    <AsciiArt :class="ui.art()" :frame="tornFrame" :size="7" :still="TORN_STILL" />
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
