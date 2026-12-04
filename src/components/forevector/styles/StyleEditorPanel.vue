<script setup lang="ts">
/**
 * Figma's "Edit style": a style's name, description and value, edited in place. Every layer and
 * text range using the style follows each change at once; a change is one undo step, and a drag
 * in a picker or a scrubbed number one step for the gesture.
 */
import { tv } from 'tailwind-variants'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  shallowRef,
  useTemplateRef,
  watch
} from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import {
  createStyleEdits,
  styleKindOfType,
  type StyleChanges
} from '@/app/forevector/styles/authoring'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppTextarea from '@/components/ui/input/AppTextarea.vue'
import { styleEditor } from '@/theme/forevector/styles'

import StyleEffectsEditor from './StyleEffectsEditor.vue'
import StyleGridsEditor from './StyleGridsEditor.vue'
import StylePaintsEditor from './StylePaintsEditor.vue'
import StyleTextEditor from './StyleTextEditor.vue'

const { styleId, focusName = false } = defineProps<{
  styleId: string
  /** Puts the name in edit, selected, as for a style just made from the Styles section. */
  focusName?: boolean
}>()
const store = useEditorStore()
const t = useMessages('panels/styles')
const cls = tv(styleEditor)()

/** The style and a copy of its layer, so each change gives the editor a new value. */
const style = useSceneComputed(() => {
  void store.state.sceneVersion
  const found = store.listSharedStyles().find((entry) => entry.id === styleId)
  const node = found ? store.graph.getNode(found.nodeId) : undefined
  return found && node ? { ...found, node: { ...node } } : null
})
const kind = computed(() => (style.value ? styleKindOfType(style.value.type) : null))

const edits = createStyleEdits(store, () => styleId)
/** Values change once every page's layers are in, so a layer on one not opened yet follows. */
const ready = shallowRef(false)

const name = shallowRef('')
const description = shallowRef('')
const editingName = shallowRef(false)
watch(
  () => style.value?.name,
  (next) => {
    if (!editingName.value) name.value = next ?? ''
  },
  { immediate: true }
)
watch(
  () => style.value?.description,
  (next) => {
    description.value = next ?? ''
  },
  { immediate: true }
)

/** What `AppInput` exposes; it is generic, so `InstanceType` cannot name it. */
const nameInput = useTemplateRef<{ focus(): void; select(): void }>('nameInput')
onMounted(async () => {
  void loadUsers()
  if (!focusName) return
  await nextTick()
  nameInput.value?.focus()
  nameInput.value?.select()
})

async function loadUsers() {
  await edits.ready()
  ready.value = true
}

// A popover closed while the name or description is in edit keeps what was typed.
onBeforeUnmount(() => {
  if (editingName.value) commitName()
  commitDescription()
})

function commitName() {
  editingName.value = false
  const current = style.value
  if (!current || name.value.trim() === current.name) return
  // A name of only slashes and spaces is no name: the style keeps its own.
  if (name.value.split('/').every((part) => part.trim() === '')) {
    name.value = current.name
    return
  }
  store.renameSharedStyles([{ id: styleId, name: name.value }])
}

function revertName(event: KeyboardEvent) {
  name.value = style.value?.name ?? ''
  ;(event.target as HTMLInputElement).blur()
}

function commitDescription() {
  const current = style.value
  if (current && description.value !== current.description)
    store.updateSharedStyle(styleId, { description: description.value })
}

function change(changes: StyleChanges, continuous?: string) {
  if (ready.value) edits.edit(changes, continuous)
}
</script>

<template>
  <div v-if="style" :class="cls.root()" data-test-id="fv-style-editor" :data-style-id="styleId">
    <label :class="cls.field()">
      <span :class="cls.label()">{{ t.name }}</span>
      <AppInput
        ref="nameInput"
        v-model="name"
        tone="panel"
        :placeholder="t.namePlaceholder"
        data-test-id="fv-style-editor-name"
        @focus="editingName = true"
        @blur="commitName"
        @keydown.stop
        @keydown.enter="($event.target as HTMLInputElement).blur()"
        @keydown.escape="revertName"
      />
    </label>
    <label :class="cls.field()">
      <span :class="cls.label()">{{ t.description }}</span>
      <AppTextarea
        v-model="description"
        :rows="2"
        :placeholder="t.descriptionPlaceholder"
        data-test-id="fv-style-editor-description"
        @keydown.stop
        @change="commitDescription"
      />
    </label>
    <template v-if="ready">
      <StylePaintsEditor
        v-if="kind === 'fill'"
        :fills="style.node.fills"
        @change="(fills, continuous) => change({ fills }, continuous)"
        @settle="edits.settle"
      />
      <StyleTextEditor
        v-else-if="kind === 'text'"
        :node="style.node"
        @change="change"
        @settle="edits.settle"
      />
      <StyleEffectsEditor
        v-else-if="kind === 'effect'"
        :node="style.node"
        @change="(effects, continuous) => change({ effects }, continuous)"
        @settle="edits.settle"
      />
      <StyleGridsEditor
        v-else-if="kind === 'grid'"
        :grids="style.node.layoutGrids"
        @change="(layoutGrids, continuous) => change({ layoutGrids }, continuous)"
        @settle="edits.settle"
      />
    </template>
  </div>
</template>
