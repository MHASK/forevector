<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import {
  OVERLAY_POSITIONS,
  type OverlayPosition,
  type PrototypeAction,
  type PrototypeOverlaySettings,
  type SceneNode
} from '@open-pencil/scene-graph'
import type { Color } from '@open-pencil/scene-graph/primitives'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { commitPreviewed, editPrototype, previewPrototype } from '@/app/forevector/prototype/edit'
import {
  ACTION_KINDS,
  actionKind,
  changeActionKind,
  destinationsFor,
  type ActionKind
} from '@/app/forevector/prototype/model'
import PanelFieldGroup from '@/components/ui/panel/PanelFieldGroup.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import AppCheckbox from '@/components/ui/toggle/AppCheckbox.vue'
import { prototypePanelTheme } from '@/theme/forevector/prototype/panel'

import { usePrototypeLabels } from './labels'
import PrototypeColorField from './PrototypeColorField.vue'
import PrototypeTextField from './PrototypeTextField.vue'
import PrototypeTransitionFields from './PrototypeTransitionFields.vue'

/**
 * Forevector: one action of an interaction: what it does, where it goes, how it gets there, and
 * for an overlay, the overlay frame's own settings, which every interaction opening it shares.
 */
const { node, action } = defineProps<{ node: SceneNode; action: PrototypeAction }>()
const emit = defineEmits<{ update: [action: PrototypeAction] }>()
const store = useEditorStore()
const panels = useMessages('panels')
const { t, actions, positions } = usePrototypeLabels()
const ui = tv(prototypePanelTheme)()

const NONE = 'none'
const kind = computed({
  get: (): ActionKind => actionKind(action),
  set: (next: ActionKind) => emit('update', changeActionKind(action, next))
})
const kindOptions = computed(() => {
  const listed: ActionKind[] = [...ACTION_KINDS]
  if (action.type === 'UNSUPPORTED') listed.push('UNSUPPORTED')
  return listed.map((value) => ({
    value,
    label: actions.value[value],
    disabled: value === 'UNSUPPORTED'
  }))
})

const destinationOptions = computed(() => {
  void store.state.sceneVersion
  return [
    { value: NONE, label: panels.value.none },
    ...destinationsFor(store.graph, node, kind.value)
      .filter((target) => target.id !== node.id)
      .map((target) => ({ value: target.id, label: target.name }))
  ]
})
const destination = computed({
  get: () => (action.type === 'NODE' ? (action.destinationId ?? NONE) : NONE),
  set: (id: string) => {
    if (action.type === 'NODE')
      emit('update', { ...action, destinationId: id === NONE ? null : id })
  }
})

/**
 * The frame an overlay action opens and its overlay settings, read anew on each change: the graph
 * changes a layer in place, so the layer itself would look unchanged.
 */
const overlayFrame = computed(() => {
  void store.state.sceneVersion
  if (action.type !== 'NODE' || !action.destinationId) return null
  if (action.navigation !== 'OVERLAY' && action.navigation !== 'SWAP') return null
  const frame = store.graph.getNode(action.destinationId)
  return frame ? { id: frame.id, overlaySettings: frame.overlaySettings } : null
})
const DEFAULT_OVERLAY: PrototypeOverlaySettings = {
  position: 'CENTER',
  closeOnClickOutside: false,
  background: null
}
const overlay = computed(() => overlayFrame.value?.overlaySettings ?? DEFAULT_OVERLAY)
const positionOptions = computed(() =>
  OVERLAY_POSITIONS.map((value) => ({ value, label: positions.value[value] }))
)
const DEFAULT_SCRIM: Color = { r: 0, g: 0, b: 0, a: 0.25 }

function setOverlay(change: Partial<PrototypeOverlaySettings>) {
  const frame = overlayFrame.value
  if (!frame) return
  editPrototype(
    store,
    frame.id,
    { overlaySettings: { ...overlay.value, ...change } },
    t.value.overlay
  )
}
const position = computed({
  get: () => overlay.value.position,
  set: (next: OverlayPosition) => setOverlay({ position: next })
})
function previewScrim(color: Color) {
  const frame = overlayFrame.value
  if (frame)
    previewPrototype(store, frame.id, { overlaySettings: { ...overlay.value, background: color } })
}
function setScrim(color: Color, previewedFrom: Color | null) {
  const frame = overlayFrame.value
  if (!frame) return
  if (!previewedFrom) return setOverlay({ background: color })
  commitPreviewed(
    store,
    frame.id,
    { overlaySettings: { ...overlay.value, background: previewedFrom } },
    { overlaySettings: { ...overlay.value, background: color } },
    t.value.overlayBackground
  )
}
</script>

<template>
  <PanelFieldGroup :label="t.action">
    <AppSelect
      v-model="kind"
      :label="t.action"
      :options="kindOptions"
      data-property="prototype-action"
    />
  </PanelFieldGroup>

  <template v-if="action.type === 'NODE'">
    <PanelFieldGroup :label="t.destination">
      <AppSelect
        v-model="destination"
        :label="t.destination"
        :options="destinationOptions"
        data-property="prototype-destination"
      />
    </PanelFieldGroup>

    <template v-if="overlayFrame">
      <PanelFieldGroup :label="t.overlayPosition">
        <AppSelect
          v-model="position"
          :label="t.overlayPosition"
          :options="positionOptions"
          data-property="prototype-overlay-position"
        />
      </PanelFieldGroup>
      <label :class="ui.check()">
        <AppCheckbox
          :model-value="overlay.closeOnClickOutside"
          :ariaLabel="t.closeOnClickOutside"
          data-property="prototype-overlay-close-outside"
          @update:model-value="setOverlay({ closeOnClickOutside: $event })"
        />
        {{ t.closeOnClickOutside }}
      </label>
      <label :class="ui.check()">
        <AppCheckbox
          :model-value="overlay.background !== null"
          :ariaLabel="t.overlayBackground"
          data-property="prototype-overlay-background"
          @update:model-value="setOverlay({ background: $event ? { ...DEFAULT_SCRIM } : null })"
        />
        {{ t.overlayBackground }}
      </label>
      <PrototypeColorField
        v-if="overlay.background"
        :color="overlay.background"
        :label="t.overlayBackground"
        @preview="previewScrim"
        @update="setScrim"
      />
    </template>

    <PrototypeTransitionFields
      :transition="action.transition"
      @update="emit('update', { ...action, transition: $event })"
    />

    <label v-if="action.navigation === 'NAVIGATE'" :class="ui.check()">
      <AppCheckbox
        :model-value="action.preserveScrollPosition"
        :ariaLabel="t.preserveScroll"
        data-property="prototype-preserve-scroll"
        @update:model-value="emit('update', { ...action, preserveScrollPosition: $event })"
      />
      {{ t.preserveScroll }}
    </label>
  </template>

  <template v-else-if="action.type === 'URL'">
    <PanelFieldGroup :label="t.url">
      <PrototypeTextField
        :value="action.url"
        :label="t.url"
        type="url"
        placeholder="https://"
        data-property="prototype-url"
        @commit="emit('update', { ...action, url: $event.trim() })"
      />
    </PanelFieldGroup>
    <label :class="ui.check()">
      <AppCheckbox
        :model-value="action.openInNewTab"
        :ariaLabel="t.openInNewTab"
        data-property="prototype-url-new-tab"
        @update:model-value="emit('update', { ...action, openInNewTab: $event })"
      />
      {{ t.openInNewTab }}
    </label>
  </template>
</template>
