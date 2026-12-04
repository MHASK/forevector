<script setup lang="ts">
/**
 * An effect style's effects in its editor: each effect's type, visibility and remove, a shadow's
 * offset, blur, spread and colour, a blur's amount; "+" adds Figma's drop shadow.
 */
import { tv } from 'tailwind-variants'

import type { Effect, SceneNode } from '@open-pencil/scene-graph'
import { useEffectsControls } from '@open-pencil/vue/controls/effects'
import { useMessages } from '@open-pencil/vue/i18n'

import ColorInput from '@/components/ColorPicker/ColorInput.vue'
import NumberField from '@/components/inputs/NumberField.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import PanelGrid from '@/components/ui/panel/PanelGrid.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import { styleEditor } from '@/theme/forevector/styles'

const { node } = defineProps<{ node: SceneNode }>()
const emit = defineEmits<{
  change: [effects: Effect[], continuous?: string]
  settle: []
}>()
const panels = useMessages('panels')
const t = useMessages('panels/styles')
const cls = tv(styleEditor)()
const effectsCtx = useEffectsControls()

function patch(index: number, changes: Partial<Effect>, continuous?: string) {
  emit(
    'change',
    node.effects.map((effect, at) =>
      at === index ? { ...structuredClone(effect), ...changes } : structuredClone(effect)
    ),
    continuous
  )
}

function add() {
  emit('change', [
    ...node.effects.map((effect) => structuredClone(effect)),
    effectsCtx.createDefaultEffect()
  ])
}

function remove(index: number) {
  emit(
    'change',
    node.effects.filter((_, at) => at !== index).map((effect) => structuredClone(effect))
  )
}

function setType(index: number, type: string) {
  effectsCtx.updateType(patch, node, index, type as Effect['type'])
}

function offset(effect: Effect, axis: 'x' | 'y', value: number) {
  return { offset: { ...effect.offset, [axis]: value } }
}
</script>

<template>
  <div :class="cls.section()" data-test-id="fv-style-effects">
    <div :class="cls.sectionHeader()">
      <span :class="cls.sectionTitle()">{{ t.properties }}</span>
      <IconButton :label="panels.addEffect" @click="add">
        <icon-lucide-plus class="size-3.5" />
      </IconButton>
    </div>
    <div
      v-for="(effect, index) in node.effects"
      :key="index"
      class="flex flex-col gap-1.5"
      data-test-id="fv-style-effect"
    >
      <div :class="cls.row()">
        <AppSelect
          class="min-w-0 flex-1"
          :model-value="effect.type"
          :options="effectsCtx.effectOptionsFor(node.effects, index)"
          :label="panels.effects"
          @update:model-value="setType(index, $event)"
        />
        <IconButton
          :label="panels.toggleVisibility"
          @click="patch(index, { visible: !effect.visible })"
        >
          <icon-lucide-eye v-if="effect.visible" class="size-3.5" />
          <icon-lucide-eye-off v-else class="size-3.5" />
        </IconButton>
        <IconButton :label="panels.removeEffect" @click="remove(index)">
          <icon-lucide-minus class="size-3.5" />
        </IconButton>
      </div>
      <template v-if="effectsCtx.isShadow(effect.type)">
        <PanelGrid :columns="2">
          <NumberField
            icon="X"
            :aria-label="panels.xAxis"
            :inherit-binding="false"
            :model-value="effect.offset.x"
            @update:model-value="patch(index, offset(effect, 'x', $event), `x:${index}`)"
            @commit="emit('settle')"
          />
          <NumberField
            icon="Y"
            :aria-label="panels.yAxis"
            :inherit-binding="false"
            :model-value="effect.offset.y"
            @update:model-value="patch(index, offset(effect, 'y', $event), `y:${index}`)"
            @commit="emit('settle')"
          />
          <NumberField
            :label="panels.blur"
            :aria-label="panels.blur"
            :inherit-binding="false"
            :min="0"
            :model-value="effect.radius"
            @update:model-value="patch(index, { radius: $event }, `radius:${index}`)"
            @commit="emit('settle')"
          >
            <template #icon><icon-lucide-droplet class="size-3" /></template>
          </NumberField>
          <NumberField
            :label="panels.spread"
            :aria-label="panels.spread"
            :inherit-binding="false"
            :model-value="effect.spread"
            @update:model-value="patch(index, { spread: $event }, `spread:${index}`)"
            @commit="emit('settle')"
          >
            <template #icon><icon-lucide-maximize-2 class="size-3" /></template>
          </NumberField>
        </PanelGrid>
        <ColorInput
          editable
          :color="effect.color"
          @update="patch(index, { color: $event }, `color:${index}`)"
          @open-change="!$event && emit('settle')"
        />
      </template>
      <NumberField
        v-else-if="effectsCtx.isBlur(effect.type)"
        :label="panels.blur"
        :aria-label="panels.blur"
        :inherit-binding="false"
        :min="0"
        :model-value="effect.radius"
        @update:model-value="patch(index, { radius: $event }, `radius:${index}`)"
        @commit="emit('settle')"
      >
        <template #icon><icon-lucide-droplet class="size-3" /></template>
      </NumberField>
    </div>
  </div>
</template>
