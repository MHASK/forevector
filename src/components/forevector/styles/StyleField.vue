<script setup lang="ts">
/**
 * The style a selection uses, as Figma UI3 shows it at the top of a property section: its swatch
 * and name, opening the style picker; "Edit style" opens its editor, and "Detach style" lets go
 * of it, the layers keeping its values.
 */
import { tv } from 'tailwind-variants'
import { computed, useTemplateRef } from 'vue'

import type { SharedStyleKind } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import { splitStyleName } from '@/app/forevector/styles'
import IconButton from '@/components/ui/button/IconButton.vue'
import { stylePicker } from '@/theme/forevector/styles'

import StylePicker from './StylePicker.vue'
import StyleSwatch from './StyleSwatch.vue'
import { useStylePicker } from './useStylePicker'

const { kind, label } = defineProps<{ kind: SharedStyleKind; label: string }>()
const state = useStylePicker(kind)
const panels = useMessages('panels')
const t = useMessages('panels/styles')
const cls = tv(stylePicker)()
const picker = useTemplateRef<InstanceType<typeof StylePicker>>('picker')

const name = computed(() => {
  if (state.mixed.value) return panels.value.mixed
  if (state.applied.value) return splitStyleName(state.applied.value.name).leaf
  return panels.value.missingStyle({ id: state.missingId.value ?? '' })
})
</script>

<template>
  <div
    v-if="state.active.value && state.hasStyle.value"
    class="mb-1.5 flex min-w-0 items-center gap-1"
    :data-property="`${kind}-style`"
    data-test-id="fv-style-field"
  >
    <StylePicker ref="picker" :kind="kind" :state="state">
      <template #trigger>
        <button type="button" :class="cls.field()" :aria-label="label">
          <StyleSwatch
            v-if="!state.mixed.value"
            :kind="kind"
            :swatch="state.applied.value?.swatch ?? null"
          />
          <span :class="state.applied.value ? cls.fieldName() : cls.fieldMuted()">
            {{ name }}
          </span>
        </button>
      </template>
    </StylePicker>
    <IconButton
      v-if="state.applied.value"
      :label="t.editStyle"
      data-test-id="fv-style-field-edit"
      @click="picker?.edit(state.applied.value?.id ?? '')"
    >
      <icon-lucide-sliders-horizontal class="size-3.5" />
    </IconButton>
    <IconButton :label="t.detachStyle" data-test-id="fv-style-field-detach" @click="state.detach()">
      <icon-lucide-unlink class="size-3.5" />
    </IconButton>
  </div>
</template>
