<script setup lang="ts">
import { useStore } from '@nanostores/vue'
import { tv } from 'tailwind-variants'
import { type ComponentPublicInstance, computed, useTemplateRef } from 'vue'

import { locale, useMessages } from '@open-pencil/vue/i18n'
import type { LayerNode } from '@open-pencil/vue/primitives/LayerTree'

import { useEditorStore } from '@/app/editor/active-store'
import {
  showsLayerIssueMark,
  type LayerIssueMark as LayerIssueMarkData
} from '@/app/editor/design-check/layers'
import { layerShownName, layerTextWords } from '@/app/forevector/layer-names'
import LayerIssueMark from '@/components/design-check/LayerIssueMark.vue'
// Forevector: who is editing inside a frame, after its name.
import LayerEditingMark from '@/components/forevector/layers/LayerEditingMark.vue'
import { COMPONENT_TYPES, nodeIcon } from '@/components/icons'
import Tip from '@/components/ui/overlay/Tip.vue'
import { pane } from '@/theme/forevector/left-pane'
import layerTreeTheme from '@/theme/layer-tree'

import LayerTreeActions from './LayerTreeActions.vue'
import LayerTreeDisclosure from './LayerTreeDisclosure.vue'
import LayerTreeDropIndicator from './LayerTreeDropIndicator.vue'
import LayerTreeRowShell from './LayerTreeRowShell.vue'
import { layerAppliedModes } from './modes/names'
import { useFullModeBadgeFitsBesideName } from './modes/useBadgeFit'
import type { LayerTreeChrome, LayerTreeItemActions } from './types'
import { useLayerTreeUI } from './ui'
import { useLayerNameCut } from './useNameCut'

const { node, level, hasChildren, selected, padLeft, expanded, actions, chrome, issue } =
  defineProps<{
    node: LayerNode
    level: number
    hasChildren: boolean
    selected: boolean
    padLeft: string
    expanded: boolean
    actions: LayerTreeItemActions
    chrome: LayerTreeChrome
    /** Design issues on the layer, or inside it, shown while it is collapsed. */
    issue?: LayerIssueMarkData | null
  }>()

const emit = defineEmits<{
  renameStart: [id: string, name: string]
}>()

const ui = useLayerTreeUI()
const store = useEditorStore()
const variables = useMessages('variables/panel')
const language = useStore(locale)
const appliedModes = computed(() => {
  void store.state.sceneVersion
  return layerAppliedModes(store.graph, node.variableModes, variables.value.numberedCollection)
})
const firstMode = computed(() => appliedModes.value[0])
const moreModes = computed(() => appliedModes.value.length - 1)
const modesLabel = computed(() => {
  const entries = appliedModes.value.map((applied) => variables.value.appliedMode(applied))
  return new Intl.ListFormat(language.value, { type: 'conjunction' }).format(entries)
})
const nameElement = useTemplateRef('name')
const fullBadgeFits = useFullModeBadgeFitsBesideName(
  {
    label: useTemplateRef('label'),
    name: nameElement,
    badge: useTemplateRef('badge'),
    fullForm: useTemplateRef('fullForm'),
    actions: useTemplateRef<ComponentPublicInstance>('actions')
  },
  [() => node.name, () => firstMode.value?.mode, moreModes, () => node.locked, () => node.visible]
)
/**
 * Forevector: a text layer's words follow its name in grey, quoted, as /canvas's layers show
 * them; a layer still named after its words reads "Text" before them.
 */
const textWords = computed(() => {
  void store.state.sceneVersion
  return layerTextWords(node.type, store.graph.getNode(node.id)?.text)
})
const shownName = computed(() =>
  layerShownName(node.name, textWords.value, store.graph.getNode(node.id)?.autoRename)
)
const nameCut = useLayerNameCut(nameElement, () => shownName.value)

const showIssue = computed(() => showsLayerIssueMark(issue, expanded))
const layerTree = tv(layerTreeTheme)
const styles = computed(() =>
  layerTree({
    expanded,
    actionsVisible: node.locked || !node.visible,
    trailingShown: node.locked || !node.visible || showIssue.value,
    selected,
    focused: chrome.focused,
    dragging: chrome.draggingId === node.id,
    visible: node.visible,
    component: COMPONENT_TYPES.has(node.type),
    slot: node.slot,
    compactModes: !fullBadgeFits.value,
    childDropTarget:
      chrome.instructionTargetId === node.id && chrome.instruction?.type === 'make-child'
  })
)

function returnPointerFocusToRow(event: FocusEvent) {
  const badge = event.currentTarget
  if (badge instanceof HTMLElement && !badge.matches(':focus-visible')) {
    badge.closest<HTMLElement>('[role="treeitem"]')?.focus({ preventScroll: true })
  }
}
</script>

<template>
  <LayerTreeRowShell
    :pad-left="padLeft"
    :content-class="styles.content({ class: ui?.content })"
    data-test-id="layers-item"
    data-slot="row"
    :data-selected="selected || undefined"
    :data-focused="chrome.focused || undefined"
    :data-dragging="chrome.draggingId === node.id || undefined"
    :data-hidden="!node.visible || undefined"
    :data-component="COMPONENT_TYPES.has(node.type) || undefined"
    :data-drop-position="
      chrome.instructionTargetId === node.id && chrome.instruction?.type === 'make-child'
        ? 'child'
        : undefined
    "
    :class="styles.row({ class: ui?.row })"
    @dblclick="emit('renameStart', node.id, node.name)"
  >
    <LayerTreeDisclosure
      :expanded="expanded"
      :label="node.name"
      :ui="{
        disclosure: styles.disclosure({ class: ui?.disclosure }),
        placeholder: styles.disclosurePlaceholder({ class: ui?.disclosurePlaceholder })
      }"
      :visible="hasChildren"
      @toggle="actions.toggleExpand"
    />

    <component :is="nodeIcon(node)" data-slot="icon" :class="styles.icon({ class: ui?.icon })" />
    <span ref="label" data-slot="label" :class="styles.label({ class: ui?.label })">
      <!-- Forevector: a text layer's words give way before its name does, as /canvas's rows. -->
      <span
        ref="name"
        data-slot="name"
        :data-cut="nameCut || undefined"
        :class="styles.name({ class: textWords ? 'shrink-0' : undefined })"
        >{{ shownName }}</span
      >
      <span v-if="textWords" data-slot="detail" :class="[pane.detail, 'min-w-0 truncate']"
        >“{{ textWords }}”</span
      >
      <!-- Forevector: who is editing inside the frame, in their colours. -->
      <LayerEditingMark :node-id="node.id" />
      <!-- Forevector: set up once pointed at, as the row's buttons' tooltips are. -->
      <Tip v-if="firstMode" lazy :label="modesLabel" as-child>
        <span
          ref="badge"
          tabindex="0"
          data-slot="variable-mode"
          :class="styles.modeBadge()"
          @focus="returnPointerFocusToRow"
        >
          <span
            ref="fullForm"
            aria-hidden="true"
            data-slot="variable-mode-full"
            :class="styles.modeFull()"
          >
            <span data-slot="variable-mode-name">{{ firstMode.mode }}</span>
            <span v-if="moreModes > 0" data-slot="variable-mode-more" :class="styles.moreModes()">
              +{{ moreModes }}
            </span>
          </span>
          <span v-if="!fullBadgeFits" aria-hidden="true" data-slot="variable-mode-count">
            {{ appliedModes.length }}
          </span>
          <span class="sr-only">{{ modesLabel }}</span>
        </span>
      </Tip>
    </span>
    <template #end>
      <span data-slot="trailing" :class="styles.trailing({ class: ui?.trailing })">
        <LayerIssueMark v-if="issue && showIssue" :mark="issue" />

        <LayerTreeActions
          ref="actions"
          :node="node"
          :ui="{
            actions: styles.actions({ class: ui?.actions }),
            action: styles.action({ class: ui?.action }),
            lockIcon: layerTree({ actionActive: node.locked }).actionIcon({
              class: ui?.actionIcon
            }),
            visibilityIcon: layerTree({ actionActive: !node.visible }).actionIcon({
              class: ui?.actionIcon
            })
          }"
          @toggle-lock="actions.toggleLock"
          @toggle-visibility="actions.toggleVisibility"
        />
      </span>
    </template>

    <!-- Forevector: only the row a drag points at holds an indicator. -->
    <LayerTreeDropIndicator
      v-if="chrome.instructionTargetId === node.id"
      active
      :instruction="chrome.instruction"
      :level="level"
      :indent="chrome.indent"
    />
  </LayerTreeRowShell>
</template>
