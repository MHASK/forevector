<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuTrigger
} from 'reka-ui'
import { onDeactivated, ref, watch } from 'vue'

import type { ExportSize } from '@open-pencil/scene-graph'
import { useRetainedPopup } from '@open-pencil/vue/lifecycle/retention'

import { exportScaleText, parseExportScale } from '@/app/forevector/export/settings'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menuItem, useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import PanelField from '@/components/ui/panel/PanelField.vue'
import { useSelectFieldTriggerUI } from '@/components/ui/select/field-trigger'

interface ExportScaleInputProps {
  presets: readonly number[]
  clamp: (scale: number) => number
  label?: string
  /** Forevector: a fixed width or height in place of the scale, typed as `512w` or `64h`. */
  size?: ExportSize
}

defineOptions({ inheritAttrs: false })

const { presets, clamp, label, size } = defineProps<ExportScaleInputProps>()

const modelValue = defineModel<number>({ required: true })
const emit = defineEmits<{ 'update:size': [size: ExportSize | undefined] }>()
/** Forevector: the field's text, `2x`, or `512w` for a fixed width. */
const shownText = () => exportScaleText({ scale: modelValue.value, size })

const { open, portalActive } = useRetainedPopup()
const inputRef = ref<HTMLInputElement | null>(null)
const text = ref('')
onDeactivated(() => {
  text.value = shownText()
})

// Keep the editable text in sync with the committed scale (e.g. 1.5 -> "1.5x").
watch([modelValue, () => size], () => (text.value = shownText()), { immediate: true })

// The field draws the frame and focus border; the input only holds the text.
const inputClass =
  'min-w-0 flex-1 self-stretch border-0 bg-transparent p-0 text-2xs tabular-nums text-surface outline-none'
const trigger = useSelectFieldTriggerUI()
const menuCls = useMenuUI({ content: 'min-w-[7rem]' })
const itemCls = menuItem({ justify: 'between' })

function commit() {
  // Forevector: `512w` and `64h` set a size, as in Figma; anything else reads as a scale.
  const entry = parseExportScale(text.value)
  if (portalActive.value && entry && 'size' in entry) {
    emit('update:size', entry.size)
    return
  }
  const parsed = Number.parseFloat(text.value.replace(/[^0-9.]/g, ''))
  if (portalActive.value && Number.isFinite(parsed) && parsed > 0) {
    if (size) emit('update:size', undefined)
    modelValue.value = clamp(parsed)
  }
  // Reformat from the resulting value: normalizes "9" -> "9x", reverts invalid
  // input, and reflects clamping (e.g. "9999999" -> "1024x").
  text.value = shownText()
}

function pick(scale: number) {
  if (size) emit('update:size', undefined)
  modelValue.value = scale
  open.value = false
}

function isActive(scale: number) {
  return !size && Math.abs(modelValue.value - scale) < 1e-9
}
</script>

<template>
  <Tip :label="label" :disabled="!label">
    <PanelField class="min-w-0 flex-1">
      <input
        ref="inputRef"
        v-model="text"
        v-bind="$attrs"
        type="text"
        :aria-label="label"
        :class="inputClass"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
        spellcheck="false"
        @focus="inputRef?.select()"
        @blur="commit"
        @keydown.enter.prevent="inputRef?.blur()"
        @keydown.escape.prevent="((text = shownText()), inputRef?.blur())"
      />
      <template #trailing>
        <AppDropdownMenuRoot v-model:open="open">
          <DropdownMenuTrigger as-child>
            <button type="button" :aria-label="label" :class="trigger.root">
              <icon-lucide-chevron-down :class="trigger.chevron" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuPortal v-if="portalActive">
            <DropdownMenuContent
              side="bottom"
              align="end"
              :side-offset="4"
              :class="menuCls.content"
            >
              <MenuScrollArea>
                <DropdownMenuItem
                  v-for="scale in presets"
                  :key="scale"
                  :class="itemCls"
                  @select="pick(scale)"
                >
                  <span>{{ scale }}x</span>
                  <icon-lucide-check v-if="isActive(scale)" class="size-3 text-primary" />
                </DropdownMenuItem>
              </MenuScrollArea>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </AppDropdownMenuRoot>
      </template>
    </PanelField>
  </Tip>
</template>
