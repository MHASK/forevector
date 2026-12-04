<script setup lang="ts">
import { computed, ref } from 'vue'

import type { Effect } from '@open-pencil/scene-graph'
import type { Color } from '@open-pencil/scene-graph/primitives'
import type { ShaderEffectNumberSetting } from '@open-pencil/scene-graph/shaders'
import type { EffectChange } from '@open-pencil/vue/controls/effects'
import { useMessages } from '@open-pencil/vue/i18n'

import ColorInput from '@/components/ColorPicker/ColorInput.vue'
import ValueSlider from '@/components/forevector/design/ValueSlider.vue'
import NumberField from '@/components/inputs/NumberField.vue'
import {
  shaderEffectSettings,
  shaderSettingChange,
  shaderSettingColor,
  shaderSettingLabel,
  shaderSettingScale,
  shownShaderSetting
} from '@/components/properties/effects/filters'
import PanelFieldGroup from '@/components/ui/panel/PanelFieldGroup.vue'

const { effect } = defineProps<{ effect: Effect }>()
const emit = defineEmits<{
  scrub: [changes: EffectChange]
  commit: [changes: EffectChange]
}>()

const panels = useMessages('panels')
const settings = computed(() => shaderEffectSettings(effect))
const sliding = ref(0)

function slide(setting: ShaderEffectNumberSetting, shown: number) {
  sliding.value = shown
  emit('scrub', shaderSettingChange(setting, shown))
}

function setColor(key: string, color: Color) {
  const setting = settings.value.find((item) => item.key === key)
  if (setting) emit('commit', shaderSettingChange(setting, color))
}
</script>

<template>
  <!-- Forevector: a shader effect's settings as the panel's shader rows: each number its label
  over a slider and a 56px field, each colour a colour row. -->
  <div class="flex flex-col gap-2" data-slot="shader-effect-settings">
    <template v-for="setting in settings" :key="setting.key">
      <PanelFieldGroup
        v-if="setting.type === 'number'"
        :label="shaderSettingLabel(panels, setting.key)"
      >
        <div class="grid grid-cols-[minmax(0,1fr)_3.5rem] items-center gap-2">
          <ValueSlider
            :value="shownShaderSetting(effect, setting)"
            :min="shaderSettingScale(setting).min"
            :max="shaderSettingScale(setting).sliderMax"
            :step="shaderSettingScale(setting).step"
            :label="shaderSettingLabel(panels, setting.key)"
            @update="slide(setting, $event)"
            @commit="emit('commit', shaderSettingChange(setting, sliding))"
          />
          <NumberField
            :suffix="shaderSettingScale(setting).suffix"
            :inherit-binding="false"
            :aria-label="shaderSettingLabel(panels, setting.key)"
            :model-value="shownShaderSetting(effect, setting)"
            :min="shaderSettingScale(setting).min"
            :max="shaderSettingScale(setting).max"
            :step="shaderSettingScale(setting).step"
            :data-property="`shader-effect-${setting.key}`"
            @update:model-value="emit('scrub', shaderSettingChange(setting, $event))"
            @commit="emit('commit', shaderSettingChange(setting, $event))"
          />
        </div>
      </PanelFieldGroup>
      <PanelFieldGroup v-else :label="shaderSettingLabel(panels, setting.key)">
        <ColorInput
          :color="shaderSettingColor(effect, setting.key)"
          editable
          :data-property="`shader-effect-${setting.key}`"
          @update="setColor(setting.key, $event)"
        />
      </PanelFieldGroup>
    </template>
  </div>
</template>
