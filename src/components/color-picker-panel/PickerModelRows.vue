<script setup lang="ts">
import { tv } from 'tailwind-variants'

import { useMessages } from '@open-pencil/vue/i18n'

import { useColorPickerPanelContext } from '@/components/color-picker-panel/context'
import { scrubChannel, usePickerModelRows } from '@/components/color-picker-panel/model-rows'
import NumberField from '@/components/inputs/NumberField.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import pickerTheme from '@/theme/forevector/paint/picker'

const ctx = useColorPickerPanelContext()
const rows = usePickerModelRows(ctx)
const picker = useMessages('panels/pickers')
const styles = tv(pickerTheme)()

function copy(css: string) {
  void navigator.clipboard?.writeText(css)
}
</script>

<template>
  <!-- Forevector: a row per colour model, three joined fields, the copy button, the letters. -->
  <div v-for="row in rows" :key="row.key" :class="styles.row()" :data-model="row.key">
    <div :class="styles.rowFields()">
      <div dir="ltr" role="group" :aria-label="row.name" :class="styles.group()">
        <NumberField
          v-for="channel in row.channels"
          :key="channel.letter"
          :aria-label="channel.label"
          :model-value="channel.value"
          :min="0"
          :max="channel.max"
          :step="channel.decimals > 0 ? 0.1 : 1"
          :ui="{
            root: styles.cell(),
            leading: 'hidden',
            field: styles.cellField(),
            display: styles.cellDisplay()
          }"
          @update:model-value="channel.set"
        />
      </div>
      <Tip :label="picker.copyColorAs({ format: row.name })">
        <AppButton
          variant="outline"
          size="xs"
          :class="styles.square()"
          class="px-0"
          :aria-label="picker.copyColorAs({ format: row.name })"
          @click="copy(row.css)"
        >
          <icon-lucide-copy class="size-3" />
        </AppButton>
      </Tip>
    </div>
    <div dir="ltr" :class="styles.letters()" aria-hidden="true">
      <span
        v-for="channel in row.channels"
        :key="channel.letter"
        :class="styles.letter()"
        @pointerdown="scrubChannel(channel, $event)"
      >
        {{ channel.letter }}
      </span>
    </div>
  </div>
</template>
