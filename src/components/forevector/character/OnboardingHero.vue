<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, shallowRef, watch } from 'vue'

import {
  HERO_ASPECT,
  HERO_EPOCH,
  heroFrame,
  heroSceneFor,
  heroStep,
  heroStill,
  type OnboardingHeroVariant
} from '@/app/forevector/character/onboarding'
import type { OnboardingStep } from '@/app/forevector/onboarding/state'
import { onboardingHeroTheme } from '@/theme/forevector/character'

import AsciiArt from './AsciiArt.vue'

/**
 * Forevector: the picture over each setup page, answering the step it is on. `variant` picks the
 * option: the dino reacting, a canvas filling in, or the dino drawn with the pen. A new step
 * carries on from the picture as it was; under reduced motion each step's settled frame shows.
 */
const { variant = 'canvas', step } = defineProps<{
  variant?: OnboardingHeroVariant
  step: OnboardingStep
}>()
const ui = tv(onboardingHeroTheme)()

const scene = shallowRef(heroSceneFor(heroStep(step)))
watch(
  () => heroStep(step),
  (next) => {
    scene.value = heroSceneFor(next)
  }
)
const frame = computed(() => heroFrame(variant, scene.value))
const still = computed(() => heroStill(scene.value))
</script>

<template>
  <AsciiArt
    :class="ui.root()"
    :frame="frame"
    :aspect="HERO_ASPECT"
    :size="8"
    :still="still"
    :epoch="HERO_EPOCH"
    :data-variant="variant"
    data-test-id="onboarding-hero"
  />
</template>
