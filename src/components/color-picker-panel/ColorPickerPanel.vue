<script setup lang="ts">
import { PopoverClose } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'
import type { VNode } from 'vue'

import type { Color } from '@open-pencil/scene-graph/primitives'
import { useColorSpaces, type OkHCLControls } from '@open-pencil/vue/controls/color-model'
import { useMessages } from '@open-pencil/vue/i18n'

import ColorAreaControl from '@/components/color-picker-panel/ColorAreaControl.vue'
import { provideColorPickerPanel } from '@/components/color-picker-panel/context'
import EyedropperButton from '@/components/color-picker-panel/EyedropperButton.vue'
import HueModeMenu from '@/components/color-picker-panel/HueModeMenu.vue'
import PickerCompare from '@/components/color-picker-panel/PickerCompare.vue'
import PickerModelRows from '@/components/color-picker-panel/PickerModelRows.vue'
import PickerStrips from '@/components/color-picker-panel/PickerStrips.vue'
import PickerValueRow from '@/components/color-picker-panel/PickerValueRow.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import pickerTheme from '@/theme/forevector/paint/picker'

const {
  color,
  okhcl = null,
  eyedropper = false
} = defineProps<{
  color: Color
  okhcl?: OkHCLControls | null
  eyedropper?: boolean
}>()
defineSlots<{
  tabs?(): VNode[]
}>()

const emit = defineEmits<{
  update: [color: Color]
}>()

provideColorPickerPanel(
  {
    get color() {
      return color
    },
    get okhcl() {
      return okhcl
    },
    get eyedropper() {
      return eyedropper
    }
  },
  emit
)

const styles = tv(pickerTheme)()
const common = useMessages('common')
const spaces = useColorSpaces()
const spaceName = computed(() => (spaces.value.stored === 'display-p3' ? 'Display P3' : 'sRGB'))
const clipped = computed(() => (okhcl?.clipped ? okhcl.previewColorSpace : undefined))
const panels = useMessages('panels')
</script>

<template>
  <!-- Forevector: the measured picker. The strip names the profile the colour is kept in (or holds
  the paint types a fill picker passes), with the eyedropper, the hue options menu and close at its
  end; the body has the area and its strips, then the comparison, the model rows and the value. -->
  <div :class="styles.root()" data-test-id="color-picker-panel">
    <div :class="styles.strip()">
      <div :class="styles.tabs()">
        <slot name="tabs">
          <span :class="[styles.tab(), styles.tabActive()]">{{ spaceName }}</span>
        </slot>
      </div>
      <div :class="styles.actions()">
        <EyedropperButton v-if="eyedropper" />
        <HueModeMenu />
        <PopoverClose as-child>
          <IconButton :label="common.close" size="xs" data-test-id="color-picker-close">
            <icon-lucide-x class="size-3" />
          </IconButton>
        </PopoverClose>
      </div>
    </div>
    <div :class="styles.body()">
      <div :class="styles.start()">
        <div :class="styles.area()"><ColorAreaControl /></div>
        <PickerStrips />
      </div>
      <div :class="styles.end()">
        <PickerCompare />
        <PickerModelRows />
        <p v-if="clipped" :class="styles.warning()">
          {{ panels.colorPreviewClipped({ space: clipped }) }}
        </p>
        <PickerValueRow />
      </div>
    </div>
  </div>
</template>
