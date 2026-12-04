<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { PrototypeDevice } from '@open-pencil/scene-graph'
import type { Color } from '@open-pencil/scene-graph/primitives'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import {
  DEFAULT_PROTOTYPE_BACKGROUND,
  DEVICE_CATEGORIES,
  deviceChoice,
  deviceFor
} from '@/app/forevector/prototype/device'
import { commitPreviewed, editPrototype, previewPrototype } from '@/app/forevector/prototype/edit'
import NumberField from '@/components/inputs/NumberField.vue'
import PanelFieldGroup from '@/components/ui/panel/PanelFieldGroup.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import AppCheckbox from '@/components/ui/toggle/AppCheckbox.vue'
import { prototypePanelTheme } from '@/theme/forevector/prototype/panel'

import { usePrototypeLabels } from './labels'
import PrototypeColorField from './PrototypeColorField.vue'

/**
 * Forevector: the page's prototype settings, as Figma UI3 shows them with nothing selected: the
 * device the player shows frames in, as a plain outline, and the colour around it.
 */
const store = useEditorStore()
const panels = useMessages('panels')
const { t } = usePrototypeLabels()
const ui = tv(prototypePanelTheme)()

// Read anew on each change: the graph changes the page in place, so it would look unchanged.
const page = computed(() => {
  void store.state.sceneVersion
  const node = store.graph.getNode(store.state.currentPageId)
  return node
    ? {
        id: node.id,
        prototypeDevice: node.prototypeDevice,
        prototypeBackground: node.prototypeBackground
      }
    : null
})
const device = computed(() => page.value?.prototypeDevice ?? null)
const background = computed<Color>(
  () => page.value?.prototypeBackground ?? DEFAULT_PROTOTYPE_BACKGROUND
)

function setDevice(next: PrototypeDevice | null) {
  if (page.value) editPrototype(store, page.value.id, { prototypeDevice: next }, t.value.device)
}

const choice = computed({
  get: () => deviceChoice(device.value),
  set: (value: string) => setDevice(deviceFor(value, device.value))
})
const groups = computed(() => [
  {
    options: [
      { value: 'NONE', label: panels.value.none },
      { value: 'PRESENTATION', label: panels.value.framePresetCategoryPresentation }
    ]
  },
  ...DEVICE_CATEGORIES.map((category) => ({
    label: panels.value[category.labelKey],
    options: category.presets.map((preset) => ({
      value: `preset:${preset.id}`,
      label: `${preset.name}  ${preset.width} × ${preset.height}`
    }))
  })),
  { options: [{ value: 'CUSTOM', label: t.value.deviceCustom }] }
])
const sized = computed(() => device.value?.type === 'CUSTOM' || device.value?.type === 'PRESET')

function setSize(axis: 'x' | 'y', value: number) {
  const current = device.value
  if (!current) return
  setDevice({
    ...current,
    type: 'CUSTOM',
    size: { ...current.size, [axis]: Math.max(1, Math.round(value)) }
  })
}

function previewBackground(color: Color) {
  if (page.value) previewPrototype(store, page.value.id, { prototypeBackground: color })
}
function setBackground(color: Color, previewedFrom: Color | null) {
  if (!page.value) return
  if (previewedFrom)
    commitPreviewed(
      store,
      page.value.id,
      { prototypeBackground: previewedFrom },
      { prototypeBackground: color },
      t.value.background
    )
  else editPrototype(store, page.value.id, { prototypeBackground: color }, t.value.background)
}
</script>

<template>
  <PanelSection :label="t.prototypeSettings" data-test-id="prototype-settings">
    <div class="flex flex-col gap-2">
      <PanelFieldGroup :label="t.device">
        <AppSelect
          v-model="choice"
          :label="t.device"
          :groups="groups"
          data-property="prototype-device"
        />
      </PanelFieldGroup>
      <template v-if="device && sized">
        <div :class="ui.pair()">
          <NumberField
            :model-value="device.size.x"
            :min="1"
            :aria-label="panels.width"
            icon="W"
            data-property="prototype-device-width"
            @commit="setSize('x', $event)"
          />
          <NumberField
            :model-value="device.size.y"
            :min="1"
            :aria-label="panels.height"
            icon="H"
            data-property="prototype-device-height"
            @commit="setSize('y', $event)"
          />
        </div>
        <label :class="ui.check()">
          <AppCheckbox
            :model-value="device.rotation === 'CCW_90'"
            :ariaLabel="t.landscape"
            data-property="prototype-device-landscape"
            @update:model-value="setDevice({ ...device, rotation: $event ? 'CCW_90' : 'NONE' })"
          />
          {{ t.landscape }}
        </label>
      </template>
      <PanelFieldGroup :label="t.background">
        <PrototypeColorField
          :color="background"
          :label="t.background"
          data-property="prototype-background"
          @preview="previewBackground"
          @update="setBackground"
        />
      </PanelFieldGroup>
    </div>
  </PanelSection>
</template>
