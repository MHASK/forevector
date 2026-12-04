<script setup lang="ts">
import { computed } from 'vue'

import type { SceneNode } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import { inspectAssets } from '@/app/forevector/inspect/assets'
import { layersCSS } from '@/app/forevector/inspect/css'
import {
  boxModel,
  effectStyleName,
  formatValue,
  inspectColors,
  inspectEffects,
  layoutRows,
  textStyleName,
  typographyRows,
  type InspectColor,
  type InspectEffectType,
  type InspectRow
} from '@/app/forevector/inspect/properties'
import { formatLength, formatNumber, inspectUnits } from '@/app/forevector/inspect/units'
import HandoffApproval from '@/components/forevector/handoff/HandoffApproval.vue'
import HandoffReadyList from '@/components/forevector/handoff/HandoffReadyList.vue'
import { nodeIcon } from '@/components/icons'
import ExportSection from '@/components/properties/ExportSection.vue'
import AppCopyButton from '@/components/ui/button/AppCopyButton.vue'
import AppPlaceholder from '@/components/ui/feedback/AppPlaceholder.vue'
import FillSwatch from '@/components/ui/paint/FillSwatch.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'

import InspectAssets from './InspectAssets.vue'
import InspectBox from './InspectBox.vue'
import InspectRowView from './InspectRow.vue'
import InspectSettings from './InspectSettings.vue'
import InspectValue from './InspectValue.vue'

/**
 * Dev Mode's Inspect tab, as Figma's: the selection read out for building it. One layer shows its
 * box model, layout, type, colours, effects, CSS and assets; several show the colours, CSS and
 * assets they share. Every value copies on a click, in the units the header's settings choose.
 */
const store = useEditorStore()
const inspect = useMessages('panels/inspect')
const common = useMessages('common')

/** How many colours show before the list says how many more there are. */
const COLOR_LIMIT = 16

const ids = useSceneComputed(() => [...store.state.selectedIds])
const nodes = useSceneComputed(() =>
  ids.value.flatMap((id) => {
    const node = store.graph.getNode(id)
    return node ? [node] : []
  })
)
const node = computed<SceneNode | null>(() => (nodes.value.length === 1 ? nodes.value[0] : null))
const units = inspectUnits

// Layers change in place, so what is read off them follows the scene, not only the selection.
const title = useSceneComputed(() =>
  node.value ? node.value.name : inspect.value.layerCount(nodes.value.length)
)
const titleIcon = useSceneComputed(() => (node.value ? nodeIcon(node.value) : undefined))

const box = useSceneComputed(() => (node.value ? boxModel(store.graph, node.value) : null))
const layout = useSceneComputed(() => (node.value ? layoutRows(store.graph, node.value) : []))
const typography = useSceneComputed(() =>
  node.value ? typographyRows(store.graph, node.value) : null
)
const textStyle = useSceneComputed(() =>
  node.value ? textStyleName(store.graph, node.value) : undefined
)
const effects = useSceneComputed(() => (node.value ? inspectEffects(store.graph, node.value) : []))
const effectStyle = useSceneComputed(() =>
  node.value ? effectStyleName(store.graph, node.value) : undefined
)
const colors = useSceneComputed(() => inspectColors(store.graph, ids.value))
const shownColors = computed(() => colors.value.slice(0, COLOR_LIMIT))
const css = useSceneComputed(() => layersCSS(store.graph, ids.value, units.value))
const assets = useSceneComputed(() => inspectAssets(store.graph, ids.value))

function rowValue(row: InspectRow): string {
  return (
    formatValue(row.value, units.value) ??
    (row.value.kind === 'label' ? inspect.value[row.value.label] : '')
  )
}

function rowNote(row: InspectRow): string | undefined {
  if (!row.sizing || row.sizing === 'FIXED') return undefined
  return row.sizing === 'HUG' ? inspect.value.hug : inspect.value.fill
}

const size = useSceneComputed(() =>
  node.value
    ? `${formatLength(node.value.width, units.value)} × ${formatLength(node.value.height, units.value)}`
    : ''
)

function colorName(color: InspectColor): string {
  if (color.value === 'IMAGE' || color.value === 'VIDEO') return inspect.value.image
  if (color.value.startsWith('GRADIENT')) return inspect.value.gradient
  return color.value
}

/** What a colour copies: its variable's code, its CSS custom property, or its hex. */
function colorCopy(color: InspectColor): string {
  return color.token?.codeSyntax ?? colorName(color)
}

const EFFECT_LABELS: Record<
  InspectEffectType,
  'dropShadow' | 'innerShadow' | 'layerBlur' | 'backgroundBlur'
> = {
  DROP_SHADOW: 'dropShadow',
  INNER_SHADOW: 'innerShadow',
  LAYER_BLUR: 'layerBlur',
  BACKGROUND_BLUR: 'backgroundBlur'
}
</script>

<template>
  <div data-test-id="inspect-panel" class="flex min-h-0 flex-1 flex-col">
    <header class="flex h-10 shrink-0 items-center gap-2 border-b border-border ps-4 pe-2">
      <component
        :is="titleIcon"
        v-if="titleIcon"
        class="size-3.5 shrink-0 text-muted"
        aria-hidden="true"
      />
      <h2
        class="min-w-0 flex-1 truncate text-xs font-medium text-surface"
        data-test-id="inspect-title"
      >
        {{ nodes.length > 0 ? title : '' }}
      </h2>
      <InspectSettings />
    </header>

    <div v-if="nodes.length === 0" class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <AppPlaceholder
        :label="inspect.noSelection"
        :description="inspect.noSelectionHint"
        :fill="false"
        size="compact"
        :ui="{ root: 'pt-10' }"
        data-test-id="inspect-empty"
      >
        <template #icon>
          <icon-lucide-ruler class="size-4" />
        </template>
      </AppPlaceholder>
      <!-- The layers marked Ready for dev, with who approved each and when. -->
      <HandoffReadyList />
    </div>

    <div v-else class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <!-- Who marked the layer Ready for dev and when, or that it changed since. -->
      <HandoffApproval />
      <PanelSection v-if="node && box" :label="inspect.layout" data-test-id="inspect-layout">
        <div class="mb-2 pe-2" :aria-label="inspect.boxModel" role="group">
          <InspectBox :label="inspect.boxParent" :sides="box.parent" :units="units">
            <InspectBox :label="inspect.boxBorder" :sides="box.border" :units="units">
              <InspectBox :label="inspect.boxPadding" :sides="box.padding" :units="units">
                <div
                  class="flex min-h-8 w-full items-center justify-center rounded border border-border px-2 py-1.5"
                >
                  <InspectValue compact :value="size" />
                </div>
              </InspectBox>
            </InspectBox>
          </InspectBox>
        </div>
        <InspectRowView
          v-for="row in layout"
          :key="row.key"
          :label="inspect[row.key]"
          :value="rowValue(row)"
          :note="rowNote(row)"
          :token="row.token"
        />
      </PanelSection>

      <PanelSection v-if="typography" :label="inspect.typography" data-test-id="inspect-typography">
        <InspectRowView v-if="textStyle" :label="inspect.textStyle" :value="textStyle" />
        <InspectRowView
          v-for="row in typography"
          :key="row.key"
          :label="inspect[row.key]"
          :value="rowValue(row)"
          :token="row.token"
        />
      </PanelSection>

      <PanelSection v-if="colors.length > 0" :label="inspect.colors" data-test-id="inspect-colors">
        <ul class="flex flex-col">
          <li
            v-for="(color, index) in shownColors"
            :key="index"
            class="flex min-h-6 min-w-0 items-center gap-2"
          >
            <FillSwatch :fill="color.fill" class="size-4 shrink-0 rounded-sm" />
            <div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
              <InspectValue
                v-if="color.token"
                mono
                :value="color.token.name"
                :copy-text="colorCopy(color)"
              />
              <InspectValue
                v-else-if="color.style"
                :value="color.style"
                :copy-text="colorName(color)"
              />
              <InspectValue :value="colorName(color)" />
              <InspectValue v-if="color.token?.codeSyntax" mono :value="color.token.codeSyntax" />
            </div>
            <span v-if="color.opacity < 1" class="shrink-0 text-2xs text-muted tabular-nums">
              {{ formatNumber(color.opacity * 100) }}%
            </span>
          </li>
        </ul>
        <p v-if="colors.length > COLOR_LIMIT" class="mt-1 text-2xs text-muted">
          {{ inspect.moreColors(colors.length - COLOR_LIMIT) }}
        </p>
      </PanelSection>

      <PanelSection
        v-if="effects.length > 0"
        :label="inspect.effects"
        data-test-id="inspect-effects"
      >
        <InspectRowView v-if="effectStyle" :label="inspect.effectStyle" :value="effectStyle" />
        <InspectRowView
          v-for="(effect, index) in effects"
          :key="index"
          :label="inspect[EFFECT_LABELS[effect.type]]"
          :value="effect.css(units)"
          :token="effect.token"
        />
      </PanelSection>

      <PanelSection :label="inspect.css" data-test-id="inspect-css">
        <template v-if="css" #actions>
          <AppCopyButton
            icon
            :value="css"
            :label="inspect.copyCSS"
            :copied-label="common.copied"
            data-test-id="inspect-copy-css"
          />
        </template>
        <pre
          v-if="css"
          class="me-2 overflow-x-auto rounded bg-panel-field p-2 font-mono text-2xs leading-relaxed whitespace-pre text-surface select-text"
          data-test-id="inspect-css-code"
          >{{ css }}</pre>
        <p v-else class="text-2xs text-muted">{{ inspect.noCSS }}</p>
      </PanelSection>

      <InspectAssets :assets="assets" />

      <ExportSection />
    </div>
  </div>
</template>
