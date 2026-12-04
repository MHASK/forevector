<script setup lang="ts">
/**
 * Figma's "Create style" from a picker's "+": a name (slashes group it), a description, and the
 * selection's value it takes. Creating applies the style to the selection at once, one undo step.
 */
import { tv } from 'tailwind-variants'
import { computed, shallowRef } from 'vue'

import type { SharedStyleKind } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import AppButton from '@/components/ui/button/AppButton.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppTextarea from '@/components/ui/input/AppTextarea.vue'
import { styleEditor } from '@/theme/forevector/styles'

import StyleValuePreview from './StyleValuePreview.vue'
import type { StylePickerState } from './useStylePicker'

const { kind, state } = defineProps<{ kind: SharedStyleKind; state: StylePickerState }>()
const emit = defineEmits<{ created: [styleId: string] }>()
const t = useMessages('panels/styles')
const cls = tv(styleEditor)()

const name = shallowRef('')
const description = shallowRef('')
const source = computed(() => state.nodes.value.at(0) ?? null)
const named = computed(() => name.value.split('/').some((part) => part.trim() !== ''))

function submit() {
  if (!named.value) return
  const id = state.create(name.value, description.value.trim())
  if (id) emit('created', id)
}
</script>

<template>
  <form :class="cls.root()" data-test-id="fv-style-create" @submit.prevent="submit">
    <label :class="cls.field()">
      <span :class="cls.label()">{{ t.name }}</span>
      <AppInput
        v-model="name"
        tone="panel"
        autofocus
        :placeholder="t.namePlaceholder"
        data-test-id="fv-style-create-name"
        @keydown.stop
      />
    </label>
    <label :class="cls.field()">
      <span :class="cls.label()">{{ t.description }}</span>
      <AppTextarea
        v-model="description"
        :rows="2"
        :placeholder="t.descriptionPlaceholder"
        @keydown.stop
      />
    </label>
    <StyleValuePreview v-if="source" :kind="kind" :node="source" />
    <div :class="cls.footer()">
      <AppButton
        type="submit"
        color="primary"
        variant="solid"
        :disabled="!named"
        data-test-id="fv-style-create-submit"
      >
        {{ t.createStyle }}
      </AppButton>
    </div>
  </form>
</template>
