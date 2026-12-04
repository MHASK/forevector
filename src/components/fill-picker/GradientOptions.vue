<script setup lang="ts">
import { PopoverClose, PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { Fill, GradientInterpolation } from '@open-pencil/scene-graph'
import { DEFAULT_GRADIENT_TRANSFORM } from '@open-pencil/scene-graph/gradient'
import { useMessages } from '@open-pencil/vue/i18n'

import {
  INTERPOLATION_SPACES,
  interpolationOf,
  withInterpolation
} from '@/components/fill-picker/gradient-interpolation'
import {
  distributeStops,
  gradientAngle,
  reverseStops,
  rotateGradient,
  setGradientAngle
} from '@/components/fill-picker/gradient-tools'
import NumberField from '@/components/inputs/NumberField.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import type { AppSelectOption } from '@/components/ui/select/select'
import gradientTheme from '@/theme/forevector/paint/gradient'
import interpolationTheme from '@/theme/forevector/paint/interpolation'

const { fill, turns = true } = defineProps<{
  fill: Fill
  turns?: boolean
}>()
const emit = defineEmits<{ update: [fill: Fill] }>()
const picker = useMessages('panels/pickers')
const panels = useMessages('panels')
const common = useMessages('common')
const styles = tv(gradientTheme)()
const cls = usePopoverUI({ content: 'w-auto p-0' })
const transform = computed(() => fill.gradientTransform ?? DEFAULT_GRADIENT_TRANSFORM)
const angle = computed(() => gradientAngle(transform.value))
const stops = computed(() => fill.gradientStops ?? [])
const blend = tv(interpolationTheme)()
const interpolations = computed<AppSelectOption<GradientInterpolation>[]>(() => [
  { value: 'SRGB', label: picker.value.interpolationStandard },
  { value: 'OKLAB', label: picker.value.interpolationOklab },
  { value: 'OKLCH', label: picker.value.interpolationOklch }
])
</script>

<template>
  <!-- Forevector: the measured Gradient options popover: the angle, flip and a quarter turn, and
  Distribute colors, which spaces the stops evenly. -->
  <AppPopoverRoot>
    <PopoverTrigger as-child>
      <IconButton :label="picker.gradientOptions" size="xs" data-test-id="gradient-options">
        <icon-lucide-sliders-horizontal class="size-3.5" />
      </IconButton>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent :class="cls.content" side="bottom" align="end" :side-offset="4">
        <div :class="styles.options({ class: blend.widened() })">
          <div :class="styles.optionsHead()">
            <span>{{ picker.gradientOptions }}</span>
            <PopoverClose as-child>
              <IconButton :label="common.close" size="xs" class="-me-1.5">
                <icon-lucide-x class="size-3" />
              </IconButton>
            </PopoverClose>
          </div>
          <div v-if="turns" :class="styles.optionsRow()">
            <span>{{ panels.rotation }}</span>
            <NumberField
              suffix="°"
              :aria-label="panels.rotation"
              :model-value="angle"
              :min="-360"
              :max="360"
              data-test-id="gradient-angle"
              @update:model-value="
                emit('update', {
                  ...fill,
                  gradientTransform: setGradientAngle(transform, $event)
                })
              "
            />
            <IconButton
              :label="panels.rotate90"
              size="xs"
              data-test-id="gradient-rotate"
              @click="emit('update', { ...fill, gradientTransform: rotateGradient(transform, 90) })"
            >
              <icon-lucide-rotate-cw class="size-3" />
            </IconButton>
          </div>
          <!-- Forevector: the space the stops blend in; plain sRGB is stored as no setting. -->
          <div :class="blend.row()">
            <span>{{ picker.gradientInterpolation }}</span>
            <AppSelect
              :model-value="interpolationOf(fill)"
              :label="picker.gradientInterpolation"
              :options="interpolations"
              data-test-id="gradient-interpolation"
              @update:model-value="emit('update', withInterpolation(fill, $event))"
            >
              <template #option="{ option }">
                <span :class="blend.option()">
                  <span :class="blend.name()">{{ option.label }}</span>
                  <span :class="blend.space()">{{ INTERPOLATION_SPACES[option.value] }}</span>
                </span>
              </template>
            </AppSelect>
          </div>
          <AppButton
            variant="outline"
            size="xs"
            class="w-full"
            data-test-id="gradient-flip"
            @click="emit('update', { ...fill, gradientStops: reverseStops(stops) })"
          >
            <icon-lucide-arrow-left-right class="size-3" />
            {{ picker.flipGradient }}
          </AppButton>
          <AppButton
            variant="outline"
            size="xs"
            class="w-full"
            data-test-id="gradient-distribute"
            @click="emit('update', { ...fill, gradientStops: distributeStops(stops) })"
          >
            {{ picker.distributeStops }}
          </AppButton>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>
