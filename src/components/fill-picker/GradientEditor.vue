<script setup lang="ts">
import { tv } from 'tailwind-variants'

import type { Fill } from '@open-pencil/scene-graph'
import { useColorCSS } from '@open-pencil/vue/controls/color-model'
import { useMessages } from '@open-pencil/vue/i18n'
import {
  GradientEditorRoot,
  GradientEditorBar,
  GradientEditorStop
} from '@open-pencil/vue/primitives/GradientEditor'
import { inputValue } from '@open-pencil/vue/shared/dom-events'

import ColorPicker from '@/components/ColorPicker/ColorPicker.vue'
import { withStopAt } from '@/components/fill-picker/gradient-tools'
import GradientOptions from '@/components/fill-picker/GradientOptions.vue'
import NumberField from '@/components/inputs/NumberField.vue'
import PaintField from '@/components/inputs/PaintField.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import gradientTheme from '@/theme/forevector/paint/gradient'

defineOptions({ inheritAttrs: false })

const { fill, types = true } = defineProps<{
  fill: Fill
  types?: boolean
}>()
const emit = defineEmits<{ update: [fill: Fill] }>()
const activeStop = defineModel<number>('activeStop')
const panels = useMessages('panels')
const editor = useMessages('editor')
const gradient = tv(gradientTheme)
const styles = gradient()
const colorCSS = useColorCSS()

function addStopAt(position: number, select: (index: number) => void) {
  const next = withStopAt(fill.gradientStops ?? [], position)
  emit('update', { ...fill, gradientStops: next.stops })
  select(next.index)
}
</script>

<template>
  <!-- Forevector: the measured gradient maker: the stop bar, the type select with the options and
  add buttons, then a colour row per stop. -->
  <GradientEditorRoot
    v-model:active-stop-index="activeStop"
    :fill="fill"
    @update="emit('update', $event)"
    v-slot="root"
  >
    <div v-bind="$attrs" :class="styles.root()">
      <GradientEditorBar
        dir="ltr"
        :stops="root.stops"
        :active-stop-index="root.activeStopIndex"
        bar-background=""
        :ui="{ bar: styles.bar() }"
        data-test-id="fill-picker-gradient-bar"
        @select-stop="root.actions.selectStop"
        @drag-stop="root.actions.dragStop"
        @add-stop="addStopAt($event, root.actions.selectStop)"
        @remove-stop="root.actions.removeStop"
        v-slot="bar"
      >
        <span :class="styles.barFill()" :style="{ background: root.barBackground }" />
        <button
          v-for="(stop, idx) in bar.stops.slice(0, -1)"
          :key="`mid-${idx}`"
          type="button"
          tabindex="-1"
          aria-hidden="true"
          :class="styles.midpoint()"
          :style="{ left: `${((stop.position + bar.stops[idx + 1].position) / 2) * 100}%` }"
          @pointerdown.stop.prevent="
            addStopAt((stop.position + bar.stops[idx + 1].position) / 2, root.actions.selectStop)
          "
        />
        <GradientEditorStop
          v-for="(stop, idx) in bar.stops"
          :key="idx"
          :stop="stop"
          :index="idx"
          :active="idx === bar.activeStopIndex"
          :dragging="idx === bar.draggingIndex"
          :removable="bar.stops.length > 2"
          :class="gradient({ selected: idx === bar.activeStopIndex }).stop()"
          :style="{ left: `${stop.position * 100}%` }"
          @select="root.actions.selectStop"
          @update-position="root.actions.updateStopPosition"
          @remove="root.actions.removeStop"
          @pointerdown.stop="bar.actions.stopPointerDown(idx, $event)"
        >
          <span :class="gradient({ selected: idx === bar.activeStopIndex }).stopFrame()">
            <span :class="styles.stopHollow()" />
            <span :class="styles.stopSwatch()" :style="{ background: colorCSS(stop.color) }" />
          </span>
        </GradientEditorStop>
      </GradientEditorBar>

      <div :class="styles.controls()">
        <AppSelect
          v-if="types"
          class="min-w-0 flex-1"
          :model-value="root.subtype"
          :options="root.subtypes"
          :label="panels.gradient"
          data-test-id="gradient-type"
          @update:model-value="root.actions.setSubtype($event)"
        >
          <template #leading>
            <span :class="styles.typePrefix()">
              <span :class="styles.typeSwatch()" :style="{ background: root.barBackground }" />
            </span>
          </template>
        </AppSelect>
        <span v-else :class="styles.stopsLabel()">{{ panels.stops }}</span>
        <GradientOptions :fill="fill" :turns="types" @update="emit('update', $event)" />
        <!-- Room for what the gradient belongs to, as a shader's way back to its own colors, or
        the canvas handles of a fill's gradient. -->
        <slot name="actions" />
        <IconButton
          :label="panels.addStop"
          size="xs"
          data-test-id="fill-picker-add-stop"
          @click="root.actions.addStop"
        >
          <icon-lucide-plus class="size-3.5" />
        </IconButton>
      </div>

      <GradientEditorStop
        v-for="(stop, idx) in root.stops"
        dir="ltr"
        :key="idx"
        :stop="stop"
        :index="idx"
        :active="idx === root.activeStopIndex"
        :removable="root.stops.length > 2"
        :interactive="false"
        :class="styles.stopRow()"
        @select="root.actions.selectStop"
        @update-position="root.actions.updateStopPosition"
        @update-color="root.actions.updateStopColor"
        @update-opacity="root.actions.updateStopOpacity"
        @remove="root.actions.removeStop"
        v-slot="s"
      >
        <PaintField
          :opacity="s.opacityPercent / 100"
          :opacity-label="panels.opacity"
          @update:opacity="s.actions.updateOpacity($event * 100)"
          @click.stop
        >
          <!-- As in Figma, a stop's colour opens a picker of its own beside this one. -->
          <template #preview>
            <ColorPicker
              :color="stop.color"
              @open-change="$event && s.actions.select()"
              @update="root.actions.updateActiveColor"
            />
          </template>
          <template #value>
            <input
              :class="styles.hex()"
              :value="s.hex"
              :aria-label="panels.fill"
              maxlength="6"
              @change="s.actions.updateColor(inputValue($event))"
              @click.stop
            />
          </template>
        </PaintField>
        <NumberField
          :class="styles.position()"
          suffix="%"
          :aria-label="panels.stops"
          :model-value="s.positionPercent"
          :min="0"
          :max="100"
          @update:model-value="s.actions.updatePosition(Number($event))"
          @click.stop
        />
        <IconButton
          :label="editor.removeGradientStop"
          size="xs"
          :disabled="root.stops.length <= 2"
          @click.stop="s.actions.remove"
        >
          <icon-lucide-minus class="size-3.5" />
        </IconButton>
      </GradientEditorStop>
    </div>
  </GradientEditorRoot>
</template>
