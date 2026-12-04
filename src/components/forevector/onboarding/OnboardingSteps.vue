<script setup lang="ts">
import { vTestId } from '@open-pencil/vue/testing'

import { onboarding } from './ui'

/**
 * Forevector: the steps down the left, as Aura's SetupFlow lists them (`setup-flow.tsx`): each
 * numbered, the one showing marked current, one passed wearing a check and opening again on a
 * click, and one not reached yet shut.
 */
const { steps, current, furthest, label } = defineProps<{
  steps: readonly { id: string; label: string }[]
  current: number
  furthest: number
  /** Names the list for assistive tech. */
  label: string
}>()
const emit = defineEmits<{ step: [index: number] }>()
const ui = onboarding()
</script>

<template>
  <nav :class="ui.nav()" :aria-label="label">
    <button
      v-for="(step, index) in steps"
      :key="step.id"
      type="button"
      :class="ui.step()"
      :aria-current="index === current ? 'step' : undefined"
      :disabled="index > furthest"
      v-test-id="`onboarding-step-${step.id}`"
      @click="emit('step', index)"
    >
      <span :class="ui.stepMark()">
        <icon-lucide-check v-if="index < furthest" :class="ui.stepCheck()" aria-hidden="true" />
        <template v-else>{{ index + 1 }}</template>
      </span>
      {{ step.label }}
    </button>
  </nav>
</template>
