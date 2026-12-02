<script setup lang="ts">
import { watchDebounced } from '@vueuse/core'
import { computed, onBeforeUnmount, shallowRef } from 'vue'

/**
 * Figma's Export section: empty until + adds a setting; each setting is a size, a suffix and a
 * format, removed with −; one button exports a file for every setting, named after the layer;
 * Preview shows what the first setting draws.
 */
import { errorMessage } from '@open-pencil/std/errors'

import {
  addExportSetting,
  EXPORT_FORMATS,
  EXPORT_SIZES,
  exportSettings,
  exportSubject,
  removeExportSetting,
  renderExport,
  sized,
  subjectKey,
  subjectName,
  updateExportSetting,
  type ExportFormat
} from '@/app/forevector/canvas/export'
import { projectError, revision } from '@/app/forevector/canvas/state'
import { fvMessages } from '@/app/forevector/messages'

import IconToggle from './IconToggle.vue'
import PropGroup from './PropGroup.vue'
import SelectField from './SelectField.vue'

const {
  board = '',
  element = null,
  slice
} = defineProps<{
  board?: string
  element?: Element | null
  /** A slice's note, exported instead of an artboard. */
  slice?: string
}>()

const t = fvMessages.canvas
const subject = computed(() => ({ board, element, slice }))
const key = computed(() => subjectKey(subject.value))
const settings = computed(() => exportSettings.get(key.value) ?? [])
const name = computed(() => subjectName(subject.value))

const sizeOptions = EXPORT_SIZES.map((size) => ({ value: size, label: size }))
const formatOptions = EXPORT_FORMATS.map((format) => ({ value: format, label: format }))

const exporting = shallowRef(false)
async function runExport() {
  exporting.value = true
  projectError.value = null
  try {
    await exportSubject(subject.value, settings.value)
  } catch (error) {
    projectError.value = `Export failed: ${errorMessage(error)}`
  } finally {
    exporting.value = false
  }
}

/** Preview: what the first setting draws, again after each edit while it is open. */
const previewOpen = shallowRef(false)
const preview = shallowRef<string | null>(null)
let previewRun = 0

async function drawPreview() {
  const first = settings.value[0]
  if (!previewOpen.value || !first) return
  const run = ++previewRun
  const format: ExportFormat = first.format === 'HTML' ? 'SVG' : first.format
  try {
    const { blob } = await renderExport(subject.value, { ...first, format })
    if (run !== previewRun) return
    if (preview.value) URL.revokeObjectURL(preview.value)
    preview.value = URL.createObjectURL(blob)
  } catch (error) {
    if (run === previewRun) projectError.value = `Preview failed: ${errorMessage(error)}`
  }
}

/** Edits come in bursts (a drag, typing): the preview draws once they settle. */
const PREVIEW_DELAY_MS = 300
watchDebounced([previewOpen, key, revision, () => settings.value[0]], drawPreview, {
  debounce: PREVIEW_DELAY_MS
})
onBeforeUnmount(() => {
  if (preview.value) URL.revokeObjectURL(preview.value)
})

const field =
  'h-6 min-w-0 rounded-[0.375rem] bg-[#2e2e2e] px-2 text-[0.75rem] text-white/90 outline-none placeholder:text-white/40 hover:bg-[#333] focus:outline-1 focus:outline-[#3b82f6]'
</script>

<template>
  <PropGroup label="Export" addable @add="addExportSetting(key)">
    <div
      v-for="setting in settings"
      :key="setting.id"
      class="flex items-center gap-1.5 ps-4 pe-2 pb-1.5"
    >
      <div
        class="flex w-16 shrink-0"
        :class="!sized(setting.format) && 'pointer-events-none opacity-40'"
      >
        <SelectField
          :options="sizeOptions"
          :value="setting.size"
          @select="(size) => updateExportSetting(key, setting.id, { size })"
        />
      </div>
      <input
        :class="[field, 'w-0 flex-1']"
        :value="setting.suffix"
        :placeholder="t.exportSuffix"
        :aria-label="t.exportSuffix"
        spellcheck="false"
        @keydown.stop
        @change="
          updateExportSetting(key, setting.id, {
            suffix: ($event.target as HTMLInputElement).value.trim()
          })
        "
      />
      <div class="flex w-[4.5rem] shrink-0">
        <SelectField
          :options="formatOptions"
          :value="setting.format"
          @select="(format) => updateExportSetting(key, setting.id, { format })"
        />
      </div>
      <IconToggle :label="t.removeExport" @click="removeExportSetting(key, setting.id)">
        <icon-lucide-minus class="size-3.5" />
      </IconToggle>
    </div>
    <template v-if="settings.length">
      <div class="px-4 pt-0.5 pb-1">
        <button
          type="button"
          class="h-6 w-full truncate rounded-[0.375rem] border border-white/[0.12] px-2 text-[0.75rem] text-white/90 hover:bg-white/[0.06] disabled:opacity-50"
          :disabled="exporting"
          @click="runExport"
        >
          {{ exporting ? 'Exporting…' : `Export ${name}` }}
        </button>
      </div>
      <button
        type="button"
        class="flex h-7 w-full items-center gap-1 ps-4 text-[0.75rem] text-white/70 hover:text-white/90"
        :aria-expanded="previewOpen"
        @click="previewOpen = !previewOpen"
      >
        <icon-lucide-chevron-right
          data-direction="reading"
          class="size-3 transition-transform"
          :class="previewOpen && 'rotate-90'"
        />
        {{ t.exportPreview }}
      </button>
      <div
        v-if="previewOpen"
        class="mx-4 mb-1 grid max-h-64 place-items-center overflow-hidden rounded-[0.375rem] bg-[conic-gradient(#3a3a3a_25%,#2e2e2e_0_50%,#3a3a3a_0_75%,#2e2e2e_0)] bg-[length:0.75rem_0.75rem] p-2"
      >
        <img v-if="preview" :src="preview" :alt="name" class="max-h-60 max-w-full object-contain" />
        <span v-else class="py-6 text-[0.75rem] text-white/45">…</span>
      </div>
    </template>
  </PropGroup>
</template>
