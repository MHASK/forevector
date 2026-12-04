<script setup lang="ts">
/**
 * A style's mark, as Figma draws it in its pickers and Local styles list: a color style's round
 * swatch, "Ag" for a text style, an effect or layout guide icon otherwise.
 */
import { tv } from 'tailwind-variants'

import type { SharedStyleKind } from '@open-pencil/scene-graph'

import { styleSwatch } from '@/theme/forevector/styles'

const { kind, swatch = null } = defineProps<{
  kind: SharedStyleKind
  /** A color style's paint as CSS. */
  swatch?: string | null
}>()
const cls = tv(styleSwatch)()
</script>

<template>
  <span :class="cls.root()" aria-hidden="true">
    <span
      v-if="kind === 'fill' || kind === 'stroke'"
      :class="cls.paint()"
      :style="{ background: swatch ?? 'transparent' }"
    />
    <span v-else-if="kind === 'text'" :class="cls.glyph()">Ag</span>
    <icon-lucide-sun-dim v-else-if="kind === 'effect'" :class="cls.icon()" />
    <icon-lucide-layout-grid v-else :class="cls.icon()" />
  </span>
</template>
