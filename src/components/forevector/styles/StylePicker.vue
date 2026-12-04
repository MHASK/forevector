<script setup lang="ts">
/**
 * Figma UI3's style picker: the file's styles of a kind in the Local styles list's order, folders
 * as groups, then its libraries'. "+" beside Close makes a style from the selection; a row's
 * "Edit style" opens the style's editor in place, and "Select all with this style" selects the
 * layers that use it.
 */
import { computed, shallowRef, watch, type VNode } from 'vue'

import type { SharedStyleKind } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { selectStyleUsers } from '@/app/forevector/styles/authoring'
import IconButton from '@/components/ui/button/IconButton.vue'
import { useInlineSide } from '@/components/ui/direction/inline-side'
import AppPicker from '@/components/ui/select/AppPicker.vue'

import { useStyleKindMessages } from './kind-messages'
import StyleCreateForm from './StyleCreateForm.vue'
import StyleEditorPanel from './StyleEditorPanel.vue'
import StyleSwatch from './StyleSwatch.vue'
import type { StylePickerState } from './useStylePicker'

const { kind, state, tooltip } = defineProps<{
  kind: SharedStyleKind
  state: StylePickerState
  /** The trigger's tooltip. */
  tooltip?: string
}>()
const slots = defineSlots<{ trigger?(): VNode[]; anchor?(): VNode[] }>()
const open = defineModel<boolean>('open', { default: false })
const store = useEditorStore()
const panels = useMessages('panels')
const common = useMessages('common')
const t = useMessages('panels/styles')
const titles = useStyleKindMessages()
const side = useInlineSide('start')

type Mode = { view: 'list' } | { view: 'create' } | { view: 'edit'; styleId: string }
const mode = shallowRef<Mode>({ view: 'list' })
const query = shallowRef('')
watch(open, (isOpen) => {
  if (!isOpen) mode.value = { view: 'list' }
})

const heading = computed(() => {
  const title = titles.value[kind]
  if (mode.value.view === 'create') return title.create
  if (mode.value.view === 'edit') return title.edit
  return title.list
})
const editingId = computed(() => (mode.value.view === 'edit' ? mode.value.styleId : null))
const emptyLabel = computed(() =>
  query.value.trim() ? panels.value.noStylesFound : t.value.noStyles
)
const selected = computed(() =>
  typeof state.styleId.value === 'string' ? state.styleId.value : undefined
)
const ui = computed(() => ({
  content: mode.value.view === 'list' ? '' : 'w-76 max-h-160',
  item: 'group/option'
}))

/** Opens the picker on a style's editor, as the field's "Edit style" does. */
function edit(styleId: string) {
  mode.value = { view: 'edit', styleId }
  open.value = true
}

async function selectUsers(styleId: string) {
  open.value = false
  await selectStyleUsers(store, styleId)
}

defineExpose({ edit })
</script>

<template>
  <AppPicker
    v-model:open="open"
    v-model:query="query"
    :heading="heading"
    :items="state.items.value"
    :selected="selected"
    :search-placeholder="panels.searchStyles"
    :empty-label="emptyLabel"
    :close-label="common.close"
    :tooltip="tooltip"
    density="compact"
    :side="side"
    :ui="ui"
    @select="state.select"
  >
    <template v-if="slots.trigger" #trigger><slot name="trigger" /></template>
    <template v-else #anchor><slot name="anchor" /></template>
    <template #actions>
      <IconButton
        v-if="mode.view === 'list'"
        :label="t.createStyle"
        data-test-id="fv-style-picker-create"
        @click="mode = { view: 'create' }"
      >
        <icon-lucide-plus class="size-3.5" />
      </IconButton>
      <IconButton
        v-else
        :label="t.backToStyles"
        data-test-id="fv-style-picker-back"
        @click="mode = { view: 'list' }"
      >
        <icon-lucide-arrow-left data-direction="reading" class="size-3.5" />
      </IconButton>
    </template>
    <template #leading="{ item }">
      <StyleSwatch :kind="kind" :swatch="state.swatchOf(item.value)" />
    </template>
    <template #trailing="{ item }">
      <span
        v-if="state.isLocal(item.value)"
        class="flex shrink-0 items-center opacity-0 group-data-[highlighted]/option:opacity-100 focus-within:opacity-100"
      >
        <IconButton
          :label="t.selectAllWithStyle"
          data-test-id="fv-style-picker-select-users"
          @pointerdown.stop
          @click.stop="selectUsers(item.value)"
          @keydown.enter.stop
          @keydown.space.stop
        >
          <icon-lucide-mouse-pointer-click class="size-3.5" />
        </IconButton>
        <IconButton
          :label="t.editStyle"
          data-test-id="fv-style-picker-edit"
          @pointerdown.stop
          @click.stop="mode = { view: 'edit', styleId: item.value }"
          @keydown.enter.stop
          @keydown.space.stop
        >
          <icon-lucide-sliders-horizontal class="size-3.5" />
        </IconButton>
      </span>
    </template>
    <template v-if="mode.view !== 'list'" #setup>
      <StyleCreateForm
        v-if="mode.view === 'create'"
        :kind="kind"
        :state="state"
        @created="open = false"
      />
      <StyleEditorPanel v-else-if="editingId" :key="editingId" :style-id="editingId" />
    </template>
  </AppPicker>
</template>
