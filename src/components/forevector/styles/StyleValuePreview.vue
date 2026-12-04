<script setup lang="ts">
/**
 * What a new style takes from the selection, shown read-only in the create form as Figma's
 * "Properties" are: each paint with its hex and opacity, the text's face and size, each effect,
 * each layout guide.
 */
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { textStyleName } from '@open-pencil/core/text'
import type { SceneNode, SharedStyleKind } from '@open-pencil/scene-graph'
import { colorToHexRaw } from '@open-pencil/scene-graph/color'
import { useMessages } from '@open-pencil/vue/i18n'

import {
  effectLabel,
  shaderEffectKind,
  shaderEffectLabel
} from '@/components/properties/effects/filters'
import { fillLabel } from '@/components/properties/fill-label'
import FillSwatch from '@/components/ui/paint/FillSwatch.vue'
import { styleEditor } from '@/theme/forevector/styles'

const { kind, node } = defineProps<{ kind: SharedStyleKind; node: SceneNode }>()
const panels = useMessages('panels')
const t = useMessages('panels/styles')
const cls = tv(styleEditor)()

const paints = computed(() => {
  if (kind === 'stroke') return node.strokes
  return kind === 'fill' ? node.fills : []
})
const effectNames = computed(() =>
  node.effects.map((effect) => {
    const shader = effect.type === 'SHADER' ? shaderEffectKind(effect) : null
    return shader ? shaderEffectLabel(panels.value, shader) : effectLabel(panels.value, effect.type)
  })
)
const lineHeight = computed(() => {
  const value = node.lineHeight
  if (!value) return panels.value.auto
  return value.unit === 'PERCENT' ? `${Math.round(value.value)}%` : String(Math.round(value.value))
})
</script>

<template>
  <div :class="cls.section()" data-test-id="fv-style-preview">
    <div :class="cls.sectionHeader()">
      <span :class="cls.sectionTitle()">{{ t.properties }}</span>
    </div>
    <template v-if="kind === 'fill' || kind === 'stroke'">
      <div v-for="(paint, index) in paints" :key="index" :class="cls.preview()">
        <FillSwatch :fill="paint" class="size-4 shrink-0 rounded-sm" />
        <span class="min-w-0 flex-1 truncate">
          {{ paint.type === 'SOLID' ? `#${colorToHexRaw(paint.color)}` : fillLabel(paint) }}
        </span>
        <span :class="cls.previewMuted()">{{ Math.round(paint.opacity * 100) }}%</span>
      </div>
    </template>
    <div v-else-if="kind === 'text'" :class="cls.preview()">
      <span class="min-w-0 flex-1 truncate">
        {{ node.fontFamily }} · {{ textStyleName(node) }} · {{ Math.round(node.fontSize) }}/{{
          lineHeight
        }}
      </span>
    </div>
    <template v-else-if="kind === 'effect'">
      <div v-for="(name, index) in effectNames" :key="index" :class="cls.preview()">
        <icon-lucide-sun-dim class="size-3.5 shrink-0 text-muted" />
        <span class="min-w-0 flex-1 truncate">{{ name }}</span>
      </div>
    </template>
    <template v-else>
      <div v-for="(grid, index) in node.layoutGrids" :key="index" :class="cls.preview()">
        <icon-lucide-layout-grid class="size-3.5 shrink-0 text-muted" />
        <span class="min-w-0 flex-1 truncate">
          {{
            grid.pattern === 'GRID'
              ? panels.gridSummaryGrid({ size: String(grid.sectionSize ?? 10) })
              : grid.pattern === 'ROWS' || grid.axis === 'Y'
                ? panels.gridRows
                : panels.gridColumns
          }}
        </span>
      </div>
    </template>
  </div>
</template>
