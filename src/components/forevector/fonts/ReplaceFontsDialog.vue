<script setup lang="ts">
import { computed, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  replaceFontsOpen,
  useReplaceFonts,
  type ReplaceFontsRow
} from '@/app/forevector/fonts/dialog'
import FontPicker from '@/components/font-picker/FontPicker.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialog from '@/components/ui/dialog/AppDialog.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

/**
 * Missing fonts, as Figma's dialog: each face the file's text is set in that can be found
 * nowhere, with how many layers use it, and a family and style to replace it with, suggested
 * first. Replace fonts replaces them all across the file in one undo step.
 */
const fonts = useMessages('fonts')
const common = useMessages('common')
const { rows, checking, replacing, load, chooseFamily, chooseStyle, styleOptions, replace } =
  useReplaceFonts()

const open = computed({
  get: () => replaceFontsOpen.value,
  set: (value: boolean) => {
    replaceFontsOpen.value = value
  }
})

// Read each time it opens, and as it mounts already open.
watch(
  open,
  (value) => {
    if (value) void load()
  },
  { immediate: true }
)

function fontName(row: ReplaceFontsRow): string {
  return `${row.font.family} ${row.font.name}`
}

/** Its layers, or the text styles set in it where no layer is. */
function usage(row: ReplaceFontsRow): string {
  const { layerIds, styleIds } = row.font
  return layerIds.length > 0 || styleIds.length === 0
    ? fonts.value.missingFontLayers(layerIds.length)
    : fonts.value.missingFontStyles(styleIds.length)
}

async function confirm() {
  if (await replace()) open.value = false
}
</script>

<template>
  <AppDialog
    v-model:open="open"
    size="wide"
    :heading="fonts.missingFonts"
    :description="fonts.missingFontsDescription"
    data-test-id="replace-fonts-dialog"
  >
    <p v-if="checking" role="status" class="text-xs text-muted">{{ fonts.checkingFonts }}</p>
    <p v-else-if="rows.length === 0" class="text-xs text-muted">{{ fonts.noMissingFonts }}</p>
    <div
      v-else
      class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,11rem)_8rem] items-center gap-x-2 gap-y-3 text-xs"
    >
      <span class="text-muted">{{ fonts.missingFont }}</span>
      <span />
      <span class="col-span-2 text-muted">{{ fonts.replacement }}</span>
      <template v-for="row in rows" :key="row.font.key">
        <div class="min-w-0" data-test-id="replace-fonts-row">
          <div class="truncate font-medium text-surface">{{ fontName(row) }}</div>
          <div class="truncate text-muted">{{ usage(row) }}</div>
        </div>
        <icon-lucide-arrow-right
          data-direction="reading"
          class="size-3.5 text-muted"
          aria-hidden="true"
        />
        <FontPicker
          :model-value="row.choice.family"
          :label="fonts.replacementFamilyLabel({ font: fontName(row) })"
          @select="chooseFamily(row, $event)"
        />
        <AppSelect
          :model-value="row.choice.style"
          :options="styleOptions(row)"
          :label="fonts.replacementStyleLabel({ font: fontName(row) })"
          @update:model-value="chooseStyle(row, $event)"
        />
      </template>
    </div>

    <template #footer>
      <AppButton color="neutral" variant="ghost" @click="open = false">
        {{ common.cancel }}
      </AppButton>
      <AppButton
        color="primary"
        variant="solid"
        :disabled="checking || rows.length === 0"
        :loading="replacing"
        data-test-id="replace-fonts-confirm"
        @click="confirm"
      >
        {{ fonts.replaceFonts }}
      </AppButton>
    </template>
  </AppDialog>
</template>
