<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'
import { ref, watch } from 'vue'

import type { ExportSetting } from '@open-pencil/scene-graph'
import { EXPORT_OPTION_DEFAULTS } from '@open-pencil/scene-graph/export-format'
import { useMessages } from '@open-pencil/vue/i18n'

import type { ExportSettingOptionPatch } from '@/app/forevector/export/settings'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import AppCheckbox from '@/components/ui/toggle/AppCheckbox.vue'

/**
 * An export row's settings, as Figma UI3 keeps them behind the row's settings button: the suffix
 * that names the file and, for SVG, how text, ids, strokes and bounds are written.
 */
const { setting } = defineProps<{ setting: ExportSetting }>()
const emit = defineEmits<{ update: [options: ExportSettingOptionPatch] }>()

const messages = useMessages('panels/export')
const popover = usePopoverUI({ content: 'w-60 p-3' })

const suffix = ref(setting.suffix ?? '')
watch(
  () => setting.suffix,
  (value) => (suffix.value = value ?? '')
)

function commitSuffix() {
  const value = suffix.value.trim()
  if (value !== (setting.suffix ?? '')) emit('update', { suffix: value })
}

type SVGOption = 'svgOutlineText' | 'svgIdAttribute' | 'svgSimplifyStroke' | 'useAbsoluteBounds'
const SVG_OPTIONS = [
  { key: 'svgOutlineText', label: 'outlineText' },
  { key: 'svgIdAttribute', label: 'includeId' },
  { key: 'svgSimplifyStroke', label: 'simplifyStroke' },
  { key: 'useAbsoluteBounds', label: 'includeBounds' }
] as const satisfies readonly { key: SVGOption; label: string }[]

function optionValue(key: SVGOption): boolean {
  return setting[key] ?? EXPORT_OPTION_DEFAULTS[key]
}
</script>

<template>
  <AppPopoverRoot>
    <PopoverTrigger as-child>
      <IconButton :label="messages.exportSettings" data-test-id="export-setting-options">
        <icon-lucide-ellipsis class="size-3.5" />
      </IconButton>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent side="left" align="start" :side-offset="8" :class="popover.content">
        <div class="flex flex-col gap-3">
          <label class="flex flex-col gap-1.5">
            <span class="text-2xs text-muted">{{ messages.suffix }}</span>
            <AppInput
              v-model="suffix"
              :placeholder="messages.suffixPlaceholder"
              :aria-label="messages.suffix"
              data-test-id="export-suffix"
              @change="commitSuffix"
              @enter="commitSuffix"
            />
          </label>
          <div v-if="setting.format === 'svg'" class="flex flex-col gap-2">
            <label
              v-for="option in SVG_OPTIONS"
              :key="option.key"
              class="flex cursor-default items-center gap-2 text-2xs text-surface"
            >
              <AppCheckbox
                :model-value="optionValue(option.key)"
                :ariaLabel="messages[option.label]"
                @update:model-value="emit('update', { [option.key]: $event })"
              />
              <span>{{ messages[option.label] }}</span>
            </label>
          </div>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>
