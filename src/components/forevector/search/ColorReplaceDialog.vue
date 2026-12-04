<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, shallowRef, watch } from 'vue'

import {
  colorSourceKey,
  type ColorSource,
  type ColorTarget,
  type DocumentColor
} from '@open-pencil/core'
import { colorToHexRaw } from '@open-pencil/scene-graph/color'
import { BLACK } from '@open-pencil/scene-graph/constants'
import type { Color } from '@open-pencil/scene-graph/primitives'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { useEditorStore } from '@/app/editor/active-store'
import {
  colorScopeLayers,
  replaceColor,
  scopeColors,
  sourceColor,
  type ColorScope
} from '@/app/forevector/search/colors'
import ColorInput from '@/components/ColorPicker/ColorInput.vue'
import PaintField from '@/components/inputs/PaintField.vue'
import { BindingPill, VariablePicker, type VariablePickerItem } from '@/components/ui/binding'
import AppButton from '@/components/ui/button/AppButton.vue'
import { AppDialogCancel, AppFormDialog } from '@/components/ui/dialog'
import AppFormField from '@/components/ui/input/AppFormField.vue'
import FillSwatch from '@/components/ui/paint/FillSwatch.vue'
import { solidFill } from '@/components/ui/paint/swatch-trigger'
import SegmentedControl from '@/components/ui/select/SegmentedControl.vue'
import colorReplaceTheme from '@/theme/forevector/search/color-replace'

/**
 * Forevector: Replace color. It lists the colours and colour variables the selection or the whole
 * file uses, most used first; the one chosen is given another colour or a variable everywhere it
 * is used there, as one undo step. A paint keeps its opacity unless the new colour sets one.
 */
const { initialScope = 'file' } = defineProps<{ initialScope?: ColorScope }>()
const open = defineModel<boolean>('open', { default: false })

const t = useMessages('panels/search')
const variablesText = useMessages('variables/panel')
const store = useEditorStore()
const ui = tv(colorReplaceTheme)()

const scope = shallowRef<ColorScope>(initialScope)
const layerIds = shallowRef<string[]>([])
const colors = shallowRef<DocumentColor[]>([])
const reading = shallowRef(false)
const chosenKey = shallowRef<string | null>(null)
const target = shallowRef<ColorTarget | null>(null)

const hasSelection = computed(() => store.state.selectedIds.size > 0)
const scopeOptions = computed(() => [
  { value: 'selection', label: t.value.scopeSelection, disabled: !hasSelection.value },
  { value: 'file', label: t.value.scopeFile }
])

const chosen = computed(
  () => colors.value.find((entry) => colorSourceKey(entry.source) === chosenKey.value) ?? null
)

const variableItems = computed<VariablePickerItem[]>(() => {
  void store.state.sceneVersion
  const { graph } = store
  return graph
    .getLiveVariables()
    .filter((variable) => variable.type === 'COLOR')
    .map((variable) => ({
      id: variable.id,
      name: variable.name,
      collection: graph.variableCollections.get(variable.collectionId)?.name,
      color: graph.resolveColorVariable(variable.id)
    }))
})

function variableName(id: string): string {
  return store.graph.variables.get(id)?.name ?? id
}

function sourceLabel(source: ColorSource): string {
  return source.kind === 'variable' ? variableName(source.variableId) : colorToHexRaw(source.color)
}

function sourceOpacity(source: ColorSource): string | null {
  if (source.kind !== 'color' || source.opacity >= 1) return null
  return `${Math.round(source.opacity * 100)}%`
}

function sourceSwatch(source: ColorSource) {
  return solidFill(sourceColor(store, source), source.kind === 'color' ? source.opacity : 1)
}

const targetColor = computed<Color>(() => {
  const value = target.value
  if (!value) return BLACK
  return value.kind === 'color' ? value.color : sourceColor(store, value)
})

/** Whether replacing would leave every use as it is. */
const unchanged = computed(() => {
  const from = chosen.value?.source
  const to = target.value
  if (!from || !to) return true
  if (to.kind === 'variable') return from.kind === 'variable' && from.variableId === to.variableId
  if (from.kind !== 'color') return false
  return (
    colorSourceKey({ kind: 'color', color: to.color, opacity: from.opacity }) ===
    colorSourceKey(from)
  )
})

function choose(entry: DocumentColor | null) {
  chosenKey.value = entry ? colorSourceKey(entry.source) : null
  target.value = entry ? { kind: 'color', color: sourceColor(store, entry.source) } : null
}

let reads = 0
async function read() {
  const read = ++reads
  reading.value = true
  try {
    const ids = await colorScopeLayers(store, scope.value)
    if (read !== reads) return
    layerIds.value = ids
    colors.value = scopeColors(store, ids)
    if (!chosen.value) choose(colors.value.at(0) ?? null)
  } finally {
    if (read === reads) reading.value = false
  }
}

function setScope(value: string) {
  scope.value = value === 'selection' ? 'selection' : 'file'
  void read()
}

watch(open, (now) => {
  if (!now) return
  scope.value = initialScope === 'selection' && hasSelection.value ? 'selection' : 'file'
  colors.value = []
  choose(null)
  void read()
})

function setColor(color: Color) {
  target.value = { kind: 'color', color: { ...color, a: 1 } }
}

function setVariable(variableId: string) {
  target.value = { kind: 'variable', variableId }
}

/** Moves the choice up or down the list, as arrow keys move through radio buttons. */
function onListKeydown(event: KeyboardEvent) {
  const steps: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 }
  const step = steps[event.key] as number | undefined
  if (step === undefined) return
  event.preventDefault()
  const at = colors.value.findIndex((entry) => colorSourceKey(entry.source) === chosenKey.value)
  const next = colors.value.at(Math.min(colors.value.length - 1, Math.max(0, at + step)))
  if (!next) return
  choose(next)
  const list = event.currentTarget as HTMLElement
  list.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
}

function submit() {
  const from = chosen.value?.source
  const to = target.value
  if (!from || !to || unchanged.value) return
  replaceColor(store, layerIds.value, from, to)
  open.value = false
}
</script>

<template>
  <AppFormDialog v-model:open="open" :heading="t.colorDialogTitle" @submit="submit">
    <AppFormField :label="t.colorScope" :label-for="false">
      <SegmentedControl
        :model-value="scope"
        :options="scopeOptions"
        :label="t.colorScope"
        data-test-id="color-replace-scope"
        @update:model-value="setScope"
      />
    </AppFormField>
    <AppFormField :label="t.colorList" :label-for="false">
      <template #default="{ labelId }">
        <div
          role="radiogroup"
          :aria-labelledby="labelId"
          :aria-busy="reading"
          :class="ui.list()"
          data-test-id="color-replace-list"
          @keydown="onListKeydown"
        >
          <p v-if="colors.length === 0" :class="ui.empty()">
            {{ reading ? t.readingColors : t.noColors }}
          </p>
          <button
            v-for="entry in colors"
            :key="colorSourceKey(entry.source)"
            v-test-id="`color-replace-option-${sourceLabel(entry.source)}`"
            type="button"
            role="radio"
            :aria-checked="chosenKey === colorSourceKey(entry.source)"
            :tabindex="chosenKey === colorSourceKey(entry.source) ? 0 : -1"
            :class="ui.option()"
            @click="choose(entry)"
          >
            <FillSwatch :fill="sourceSwatch(entry.source)" :ui="{ root: ui.swatch() }" />
            <span :class="ui.label()">{{ sourceLabel(entry.source) }}</span>
            <span v-if="sourceOpacity(entry.source)" :class="ui.opacity()">
              {{ sourceOpacity(entry.source) }}
            </span>
            <span :class="ui.count()">{{ t.colorUses(entry.count) }}</span>
          </button>
        </div>
      </template>
    </AppFormField>
    <AppFormField :label="t.colorReplaceWith" :label-for="false">
      <PaintField v-if="target?.kind === 'variable'" tone="form">
        <template #preview>
          <FillSwatch :fill="solidFill(targetColor)" :ui="{ root: ui.swatch() }" />
        </template>
        <template #value>
          <BindingPill class="min-w-0 flex-1" :label="variableName(target.variableId)" />
        </template>
        <template #binding>
          <VariablePicker
            :items="variableItems"
            :selected="target.variableId"
            state="bound"
            :trigger-label="variablesText.useVariable"
            :search-placeholder="variablesText.searchVariables"
            :empty-label="variablesText.noMatchingVariables"
            :detach-label="variablesText.detachVariable"
            @select="setVariable"
            @detach="setColor(targetColor)"
          />
        </template>
      </PaintField>
      <ColorInput
        v-else
        :color="targetColor"
        editable
        tone="form"
        data-test-id="color-replace-target"
        @update="setColor"
      >
        <template #binding>
          <VariablePicker
            :items="variableItems"
            state="unbound"
            :trigger-label="variablesText.useVariable"
            :search-placeholder="variablesText.searchVariables"
            :empty-label="variablesText.noMatchingVariables"
            :detach-label="variablesText.detachVariable"
            @select="setVariable"
          />
        </template>
      </ColorInput>
    </AppFormField>
    <template #footer>
      <AppDialogCancel />
      <AppButton
        type="submit"
        variant="solid"
        color="primary"
        :disabled="unchanged || reading"
        data-test-id="color-replace-submit"
      >
        {{ t.replaceAll }}
      </AppButton>
    </template>
  </AppFormDialog>
</template>
