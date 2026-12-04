<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { PrototypeTransition } from '@open-pencil/scene-graph'

import {
  ANIMATION_KINDS,
  animationDirection,
  animationKind,
  changeAnimation,
  changeDirection,
  type AnimationKind
} from '@/app/forevector/prototype/model'
import NumberField from '@/components/inputs/NumberField.vue'
import AnimateDirection from '@/components/slides/animate/AnimateDirection.vue'
import PanelFieldGroup from '@/components/ui/panel/PanelFieldGroup.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import AppCheckbox from '@/components/ui/toggle/AppCheckbox.vue'
import EasingField from '@/components/variables/easing/EasingField.vue'
import { prototypePanelTheme } from '@/theme/forevector/prototype/panel'

import { usePrototypeLabels } from './labels'

/**
 * Forevector: how an action's destination comes in: Instant or an animation, its direction,
 * duration and easing (the easing editor variables use), and whether moving styles animate the
 * layers both frames name alike, as Figma's Animation group in an interaction's details.
 */
const { transition } = defineProps<{ transition: PrototypeTransition | null }>()
const emit = defineEmits<{ update: [transition: PrototypeTransition | null] }>()
const { t, slides, animations } = usePrototypeLabels()
const ui = tv(prototypePanelTheme)()

const kind = computed({
  get: () => animationKind(transition),
  set: (next: AnimationKind) => emit('update', changeAnimation(transition, next))
})
const kindOptions = computed(() =>
  ANIMATION_KINDS.map((value) => ({ value, label: animations.value[value] }))
)
const direction = computed(() => animationDirection(transition))
/** Milliseconds, to the hundredth, as the duration field reads. */
const durationMs = computed(() => Number(((transition?.duration ?? 0) * 1000).toFixed(2)))

function patch(change: Partial<PrototypeTransition>) {
  if (transition) emit('update', { ...transition, ...change })
}
</script>

<template>
  <PanelFieldGroup :label="t.animation">
    <AppSelect
      v-model="kind"
      :label="t.animation"
      :options="kindOptions"
      data-property="prototype-animation"
    />
  </PanelFieldGroup>
  <template v-if="transition">
    <PanelFieldGroup v-if="direction" :label="slides.direction">
      <AnimateDirection
        :direction="direction"
        name="prototype-animation-direction"
        @update="emit('update', changeDirection(transition, $event))"
      />
    </PanelFieldGroup>
    <div :class="ui.pair()">
      <PanelFieldGroup :label="slides.duration">
        <NumberField
          :model-value="durationMs"
          :min="1"
          :max="10000"
          :step="50"
          suffix="ms"
          :aria-label="slides.duration"
          data-property="prototype-animation-duration"
          @commit="patch({ duration: Math.max(1, $event) / 1000 })"
        >
          <template #icon><icon-lucide-timer class="size-3.5" /></template>
        </NumberField>
      </PanelFieldGroup>
      <PanelFieldGroup :label="slides.easing">
        <EasingField
          :easing="transition.easing"
          :label="slides.easing"
          tone="panel"
          @update="patch({ easing: $event })"
        />
      </PanelFieldGroup>
    </div>
    <label v-if="direction" :class="ui.check()">
      <AppCheckbox
        :model-value="transition.matchLayers"
        :ariaLabel="t.matchLayers"
        data-property="prototype-match-layers"
        @update:model-value="patch({ matchLayers: $event })"
      />
      {{ t.matchLayers }}
    </label>
  </template>
</template>
