<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { computed, onBeforeUnmount, onMounted, shallowRef } from 'vue'

import type { ShaderPreset } from '@open-pencil/scene-graph/shaders'
import {
  loadShaderCatalog,
  setShaderEffectProp,
  shaderEffectLabel,
  type ShaderEffect
} from '@open-pencil/vue/controls/shader'

import ShaderEffectControls from './ShaderEffectControls.vue'

const { preset } = defineProps<{ preset: ShaderPreset | null }>()
const emit = defineEmits<{
  update: [preset: ShaderPreset]
  commit: []
}>()

const catalog = shallowRef<ShaderEffect[]>([])
onMounted(async () => {
  catalog.value = await loadShaderCatalog()
})

const rows = computed(() =>
  (preset?.components ?? [])
    .map((component, index) => ({
      index,
      component,
      effect: catalog.value.find((effect) => effect.name === component.type)
    }))
    .reverse()
)

let pressed = false
let changed = false

function end() {
  if (changed) emit('commit')
  changed = false
}

useEventListener(
  'pointerdown',
  (event: PointerEvent) => {
    if (event.button === 0) pressed = true
  },
  { capture: true }
)
useEventListener(['pointerup', 'pointercancel'], () => {
  if (!pressed) return
  pressed = false
  setTimeout(end, 0)
})
onBeforeUnmount(end)

function set(index: number, key: string, value: unknown) {
  if (!preset) return
  emit('update', setShaderEffectProp(preset, index, key, value))
  changed = true
  if (!pressed) end()
}
</script>

<template>
  <!-- Forevector: a shader fill's parameters under its row, as the measured panel lists a shader's:
  each effect's settings in its order, top first, named when the shader stacks several. A drag,
  here or in a colour's picker, is one step: changes made while a press is held commit on its
  release, others at once. -->
  <div class="flex flex-col gap-3" data-test-id="shader-fill-parameters">
    <section
      v-for="row in rows"
      :key="`${row.index}:${row.component.type}`"
      class="flex flex-col gap-2"
      :data-shader-effect="row.component.type"
    >
      <h4
        v-if="rows.length > 1"
        class="flex h-4 items-center truncate text-xs font-medium text-gray-1"
      >
        {{ shaderEffectLabel(row.component.type) }}
      </h4>
      <ShaderEffectControls
        v-if="row.effect"
        :effect="row.effect"
        :component="row.component"
        @set="(key, value) => set(row.index, key, value)"
      />
    </section>
  </div>
</template>
