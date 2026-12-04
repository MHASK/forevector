<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { useSelectionColors } from '@open-pencil/vue/controls/selection-colors'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import ReplaceColorsButton from '@/components/forevector/search/ReplaceColorsButton.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'

import SelectionColorRow from './SelectionColorRow.vue'

/**
 * Forevector: how many colours show before "See all N colors", as Figma lists a few. A large
 * selection holds a hundred colours, whose rows took a thousand elements on each selection.
 */
const SHOWN_COLORS = 8

/** Figma's Selection colors: each colour in the selection, recoloured everywhere it is used. */
const selection = useSelectionColors()
const panels = useMessages('panels')
const store = useEditorStore()

// Forevector: every colour shows once asked for, until the selection changes.
const showsAll = ref(false)
watch(
  () => store.state.selectedIds,
  () => {
    showsAll.value = false
  }
)
const rows = computed(() =>
  showsAll.value ? selection.colors.value : selection.colors.value.slice(0, SHOWN_COLORS)
)
const hiddenCount = computed(() => selection.colors.value.length - rows.value.length)

function onPickerOpenChange(open: boolean) {
  if (open) selection.begin()
  else selection.finish()
}
</script>

<template>
  <PanelSection
    v-if="selection.shown.value"
    :label="panels.selectionColors"
    data-test-id="selection-colors"
  >
    <!-- Forevector: Replace color, to give a colour a variable or replace it across the file. -->
    <template #actions><ReplaceColorsButton /></template>
    <div class="flex flex-col gap-2">
      <!-- Forevector: rows of their own, kept in place, so a new selection redraws only what changed. -->
      <SelectionColorRow
        v-for="(entry, index) in rows"
        :key="index"
        :color="entry.color"
        :opacity="entry.opacity"
        :count="entry.count"
        @replace="selection.replace(index, $event)"
        @picker-open-change="onPickerOpenChange"
      />
      <AppButton
        v-if="hiddenCount > 0"
        variant="outline"
        size="xs"
        class="w-full"
        data-test-id="selection-colors-see-all"
        @click="showsAll = true"
      >
        {{ panels.seeAllSelectionColors(selection.colors.value.length) }}
      </AppButton>
    </div>
  </PanelSection>
</template>
