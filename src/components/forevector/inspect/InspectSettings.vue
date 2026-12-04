<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'
import { computed, ref, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { inspectUnits, setInspectUnit, setRemBase } from '@/app/forevector/inspect/units'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import SegmentedControl from '@/components/ui/select/SegmentedControl.vue'

/**
 * The Inspect header's code settings, as Figma's Dev Mode keeps them in its panel menu: the unit
 * lengths are written in, pixels or rem, and how many pixels one rem stands for.
 */
const inspect = useMessages('panels/inspect')
const popover = usePopoverUI({ content: 'w-56 p-3' })

const unitOptions = computed(() => [
  { value: 'px', label: inspect.value.unitPixels },
  { value: 'rem', label: inspect.value.unitRem }
])

const remBase = ref(inspectUnits.value.remBase)
watch(
  () => inspectUnits.value.remBase,
  (base) => (remBase.value = base)
)

function changeUnit(unit: string) {
  setInspectUnit(unit === 'rem' ? 'rem' : 'px')
}

function commitRemBase() {
  setRemBase(Number(remBase.value))
  remBase.value = inspectUnits.value.remBase
}
</script>

<template>
  <AppPopoverRoot>
    <PopoverTrigger as-child>
      <IconButton :label="inspect.codeSettings" data-test-id="inspect-settings">
        <icon-lucide-settings-2 class="size-3.5" />
      </IconButton>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent side="bottom" align="end" :side-offset="4" :class="popover.content">
        <div class="flex flex-col gap-3">
          <div class="flex flex-col gap-1.5">
            <span class="text-2xs text-muted">{{ inspect.units }}</span>
            <SegmentedControl
              :model-value="inspectUnits.unit"
              :options="unitOptions"
              :label="inspect.units"
              data-test-id="inspect-units"
              :ui="{ root: 'w-full' }"
              @update:model-value="changeUnit"
            />
          </div>
          <label class="flex items-center justify-between gap-2">
            <span class="text-2xs text-muted">{{ inspect.remBase }}</span>
            <AppInput
              v-model="remBase"
              type="number"
              :min="1"
              :max="256"
              :step="1"
              :aria-label="inspect.remBase"
              data-test-id="inspect-rem-base"
              class="w-16"
              @change="commitRemBase"
              @enter="commitRemBase"
            />
          </label>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>
