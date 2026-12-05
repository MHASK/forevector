<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, shallowRef, watch } from 'vue'

import {
  HERO_ASPECT,
  HERO_EPOCH,
  heroFrame,
  heroSceneFor,
  heroStep,
  heroStill
} from '@/app/forevector/character/onboarding'
import type { OnboardingStep } from '@/app/forevector/onboarding/state'
import { onboardingHeroTheme } from '@/theme/forevector/character'

import AsciiArt from './AsciiArt.vue'

/**
 * The picture over each setup page, answering the step it is on: a canvas filling in.
 * A new step carries on from the picture as it was; under reduced motion each step's settled frame
 * shows.
 */
const { step } = defineProps<{ step: OnboardingStep }>()
const ui = tv(onboardingHeroTheme)()

const scene = shallowRef(heroSceneFor(heroStep(step)))
watch(
  () => heroStep(step),
  (next) => {
    scene.value = heroSceneFor(next)
  }
)
const frame = computed(() => heroFrame(scene.value))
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
    data-test-id="onboarding-hero"
  />
</template>
