<script setup lang="ts">
/**
 * The Properties tab for a section or a slice, as Figma's: its name, Position and Dimensions; a
 * section's Fill; a slice's Export, which writes whatever lies under it. The name is edited on
 * the canvas too, by double-clicking it.
 */
import { computed } from 'vue'

import { editNote, SECTION, SECTION_FILL } from '@/app/forevector/canvas/notes'
import { project, revision, scan } from '@/app/forevector/canvas/state'
import { fvMessages } from '@/app/forevector/messages'

import ColorField from '../fields/ColorField.vue'
import ExportProps from '../fields/ExportProps.vue'
import PropField from '../fields/PropField.vue'
import PropRow from '../fields/PropRow.vue'
import PropSection from '../fields/PropSection.vue'

const { id } = defineProps<{ id: string }>()

const note = computed(() => {
  void revision.value
  return project.value?.manifest.notes[id] ?? null
})
const section = computed(() => note.value?.kind === SECTION)

function setNumber(key: 'x' | 'y' | 'w' | 'h', value: string) {
  const number = Number.parseFloat(value)
  if (!Number.isFinite(number)) return
  const min = key === 'w' || key === 'h' ? 1 : Number.NEGATIVE_INFINITY
  editNote((spec) => (spec[key] = Math.max(min, Math.round(number))))
}

function rename(value: string) {
  const name = value.trim()
  if (name) editNote((spec) => (spec.text = name))
}
</script>

<template>
  <div v-if="note" class="pb-6">
    <div class="flex h-12 items-center ps-4 pe-2">
      <h2 class="min-w-0 flex-1 truncate text-[0.8125rem] leading-[1.375rem] font-[550]">
        {{ section ? fvMessages.section : fvMessages.slice }}
      </h2>
    </div>

    <PropSection label="Name">
      <PropRow>
        <PropField class="col-span-2" :value="note.text" label="Name" @commit="rename" />
      </PropRow>
    </PropSection>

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
        <PropField :value="String(note.w ?? 0)" label="Width" @commit="(v) => setNumber('w', v)">
          <template #icon>W</template>
        </PropField>
        <PropField :value="String(note.h ?? 0)" label="Height" @commit="(v) => setNumber('h', v)">
          <template #icon>H</template>
        </PropField>
      </PropRow>
    </PropSection>

    <PropSection v-if="section" label="Fill">
      <PropRow>
        <ColorField
          class="col-span-2"
          :value="note.color ?? SECTION_FILL"
          :theme="scan.colors"
          @commit="(v) => editNote((spec) => (spec.color = v ?? undefined))"
        />
      </PropRow>
    </PropSection>
    <ExportProps v-else :slice="id" />
  </div>
</template>
