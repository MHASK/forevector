<script setup lang="ts">
/**
 * The Properties tab for a canvas note, laid out as Figma's is for a text layer: Position,
 * Layout (a title hugs its text unless it is given a width), Appearance, Typography and Fill. A
 * title's fill is its text; a sticky note's is its paper. Its text is edited on the canvas, by
 * double-clicking it, as in Figma.
 */
import { computed } from 'vue'

import { WEIGHT_NAMES } from '@/app/forevector/canvas/inspect'
import {
  DEFAULT_FAMILY,
  editNote,
  isTitle,
  type NoteStyleKey,
  NOTE_DEFAULTS,
  noteDefaults,
  STICKY
} from '@/app/forevector/canvas/notes'
import type { NoteSpec } from '@/app/forevector/canvas/project'
import { px } from '@/app/forevector/canvas/props'
import { noteSizes, project, revision, scan } from '@/app/forevector/canvas/state'

import ColorField from '../fields/ColorField.vue'
import ModeMenu from '../fields/ModeMenu.vue'
import PropField from '../fields/PropField.vue'
import PropRow from '../fields/PropRow.vue'
import PropSection from '../fields/PropSection.vue'
import PropSegments from '../fields/PropSegments.vue'
import SelectField from '../fields/SelectField.vue'
import { fontOptions, TEXT_ALIGNS, WEIGHT_OPTIONS } from './text-options'

const { id } = defineProps<{ id: string }>()

const note = computed(() => {
  void revision.value
  return project.value?.manifest.notes[id] ?? null
})
const title = computed(() => (note.value ? isTitle(note.value) : false))
const defaults = computed(() => (note.value ? noteDefaults(note.value) : NOTE_DEFAULTS[STICKY]))
const measured = computed(() => noteSizes.value[id])
const fonts = computed(() => fontOptions(scan.value.fonts))

/** Sets one of the note's styles; nothing clears it back to the default. */
function set<K extends NoteStyleKey>(key: K, value: NoteSpec[K] | undefined) {
  editNote((spec) => {
    spec[key] = value
  })
}

function setNumber(key: 'x' | 'y', value: string) {
  const number = Number.parseFloat(value)
  if (Number.isFinite(number)) editNote((spec) => (spec[key] = Math.round(number)))
}

/** A title's width is its text's, which hugs its words until it is fixed; a sticky note's its paper's. */
const widthKey = computed(() => (title.value ? 'textWidth' : 'w'))
const width = computed(() => {
  if (title.value) return note.value?.textWidth === undefined ? 'Hug' : String(note.value.textWidth)
  return String(note.value?.w ?? NOTE_DEFAULTS[STICKY].width)
})
function setWidth(value: string) {
  const number = Number.parseFloat(value)
  if (Number.isFinite(number) && number > 0) set(widthKey.value, Math.round(number))
}

const WIDTH_MODES = [
  { value: 'hug', label: 'Hug contents' },
  { value: 'fixed', label: 'Fixed width' }
] as const
function setWidthMode(mode: 'hug' | 'fixed') {
  if (mode === 'hug') set('textWidth', undefined)
  else set('textWidth', Math.round(measured.value?.w ?? 0) || 480)
}

const opacity = computed(() => String(Math.round((note.value?.opacity ?? 1) * 100)))
function setOpacity(value: string) {
  const percent = Number.parseFloat(value)
  if (!Number.isFinite(percent)) return
  set('opacity', percent >= 100 ? undefined : Math.max(0, percent) / 100)
}

function setSize(value: string) {
  const number = Number.parseFloat(value)
  if (Number.isFinite(number) && number > 0) set('size', number)
}

/** A blank or `auto` line height, or a zero letter spacing, goes back to the default. */
function setSpacing(key: 'lineHeight' | 'letterSpacing', value: string) {
  const text = value.trim().toLowerCase()
  const reset = text === '' || text === 'auto' || text === 'normal' || Number.parseFloat(text) === 0
  set(key, reset ? undefined : (px(text) ?? undefined))
}
</script>

<template>
  <div v-if="note" class="pb-6">
    <div class="flex h-12 items-center ps-4 pe-2">
      <h2 class="min-w-0 flex-1 truncate text-[0.8125rem] leading-[1.375rem] font-[550]">
        {{ title ? 'Title' : 'Sticky note' }}
      </h2>
    </div>

    <PropSection label="Position">
      <PropRow label="Position">
        <PropField :value="String(note.x)" label="X" @commit="(v) => setNumber('x', v)">
          <template #icon>X</template>
        </PropField>
        <PropField :value="String(note.y)" label="Y" @commit="(v) => setNumber('y', v)">
          <template #icon>Y</template>
        </PropField>
      </PropRow>
    </PropSection>

    <PropSection label="Layout">
      <PropRow label="Dimensions">
        <PropField :value="width" label="Width" @commit="setWidth">
          <template #icon>W</template>
          <template v-if="title" #trailing>
            <ModeMenu
              :options="[...WIDTH_MODES]"
              :value="note.textWidth === undefined ? 'hug' : 'fixed'"
              label="Width sizing"
              @select="setWidthMode"
            />
          </template>
        </PropField>
        <PropField value="Hug" label="Height" disabled>
          <template #icon>H</template>
        </PropField>
      </PropRow>
    </PropSection>

    <PropSection label="Appearance">
      <PropRow label="Opacity">
        <PropField :value="opacity" unit="%" label="Opacity" @commit="setOpacity">
          <template #icon><icon-lucide-blend class="size-3" /></template>
        </PropField>
      </PropRow>
    </PropSection>

    <PropSection label="Typography">
      <PropRow>
        <div class="col-span-2 flex">
          <SelectField
            :options="fonts"
            :value="note.family ?? DEFAULT_FAMILY"
            searchable
            placeholder="Search fonts"
            @select="(family) => set('family', family)"
          />
        </div>
      </PropRow>
      <PropRow>
        <div class="flex min-w-0">
          <SelectField
            :options="WEIGHT_OPTIONS"
            :value="note.weight ?? defaults.weight"
            :display="WEIGHT_NAMES[note.weight ?? defaults.weight]"
            @select="(weight) => set('weight', weight)"
          />
        </div>
        <PropField
          :value="String(note.size ?? defaults.size)"
          label="Font size"
          @commit="setSize"
        />
      </PropRow>
      <PropRow :label="['Line height', 'Letter spacing']">
        <PropField
          :value="note.lineHeight ?? 'Auto'"
          label="Line height"
          @commit="(v) => setSpacing('lineHeight', v)"
        >
          <template #icon><icon-lucide-move-vertical class="size-3" /></template>
        </PropField>
        <PropField
          :value="note.letterSpacing ?? '0'"
          :step="0.1"
          label="Letter spacing"
          @commit="(v) => setSpacing('letterSpacing', v)"
        >
          <template #icon><icon-lucide-move-horizontal class="size-3" /></template>
        </PropField>
      </PropRow>
      <PropRow label="Alignment">
        <div class="flex min-w-0">
          <PropSegments
            :options="[...TEXT_ALIGNS]"
            :value="note.align ?? 'left'"
            @select="(align) => set('align', align === 'left' ? undefined : align)"
          />
        </div>
      </PropRow>
    </PropSection>

    <PropSection label="Fill">
      <PropRow>
        <ColorField
          class="col-span-2"
          :value="note.color ?? defaults.color"
          :theme="scan.colors"
          @commit="(color) => set('color', color ?? undefined)"
        />
      </PropRow>
    </PropSection>
  </div>
</template>
