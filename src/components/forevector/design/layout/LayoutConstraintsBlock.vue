<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { ConstraintType } from '@open-pencil/scene-graph'
import { MIXED } from '@open-pencil/vue/controls/node-props'
import { useMessages } from '@open-pencil/vue/i18n'
import { ConstraintsControlRoot } from '@open-pencil/vue/primitives/ConstraintsControl'

import { useLayoutRows } from '@/app/forevector/design/use-layout-rows'
import PanelReveal from '@/components/forevector/design/PanelReveal.vue'
import ConstraintsPinControl from '@/components/properties/constraints/ConstraintsPinControl.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import constraintsTheme from '@/theme/constraints'

const panels = useMessages('panels')
const styles = tv(constraintsTheme)()
const rows = useLayoutRows()
type ConstraintSelectValue = ConstraintType | 'MIXED'

const horizontalOptions = computed<Array<{ value: ConstraintSelectValue; label: string }>>(() => [
  { value: 'MIN', label: panels.value.constraintLeft },
  { value: 'CENTER', label: panels.value.constraintCenter },
  { value: 'MAX', label: panels.value.constraintRight },
  { value: 'STRETCH', label: panels.value.constraintLeftAndRight },
  { value: 'SCALE', label: panels.value.constraintScale }
])
const verticalOptions = computed<Array<{ value: ConstraintSelectValue; label: string }>>(() => [
  { value: 'MIN', label: panels.value.constraintTop },
  { value: 'CENTER', label: panels.value.constraintCenter },
  { value: 'MAX', label: panels.value.constraintBottom },
  { value: 'STRETCH', label: panels.value.constraintTopAndBottom },
  { value: 'SCALE', label: panels.value.constraintScale }
])

function optionsWithMixed(
  options: Array<{ value: ConstraintSelectValue; label: string }>,
  mixed: boolean
) {
  return mixed ? [{ value: 'MIXED' as const, label: panels.value.mixed }, ...options] : options
}
</script>

<template>
  <!-- Forevector: constraints inside Layout, only where they apply: a layer in a frame without
  auto layout, or one absolute in an auto layout. They ease in and out as that changes. The two
  selects stack 8 apart in the wide column, each with its line glyph, and the 80 x 56 pad sits
  beside them. -->
  <ConstraintsControlRoot v-slot="{ active, horizontal, vertical, actions }">
    <PanelReveal :show="active && rows?.constraints === true">
      <div
        role="group"
        :aria-label="panels.constraints"
        data-property="constraints"
        :class="styles.root()"
      >
        <div :class="styles.selects()">
          <AppSelect
            :model-value="horizontal === MIXED ? 'MIXED' : horizontal"
            :label="panels.horizontalConstraint"
            :options="optionsWithMixed(horizontalOptions, horizontal === MIXED)"
            @update:model-value="
              (value: ConstraintSelectValue) => value !== 'MIXED' && actions.setHorizontal(value)
            "
          >
            <template #leading>
              <span :class="styles.glyph()"><icon-lucide-move-horizontal /></span>
            </template>
          </AppSelect>
          <AppSelect
            :model-value="vertical === MIXED ? 'MIXED' : vertical"
            :label="panels.verticalConstraint"
            :options="optionsWithMixed(verticalOptions, vertical === MIXED)"
            @update:model-value="
              (value: ConstraintSelectValue) => value !== 'MIXED' && actions.setVertical(value)
            "
          >
            <template #leading>
              <span :class="styles.glyph()"><icon-lucide-move-vertical /></span>
            </template>
          </AppSelect>
        </div>
        <ConstraintsPinControl :horizontal="horizontal" :vertical="vertical" :actions="actions" />
      </div>
    </PanelReveal>
  </ConstraintsControlRoot>
</template>
