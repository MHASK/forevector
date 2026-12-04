<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { computed, onMounted, ref, shallowRef, useTemplateRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { mainValuesIn } from '@/app/forevector/versions/board/main-values'
import type { PropertyGroup } from '@/app/forevector/versions/engine/types'
import { useTooltipUI } from '@/components/ui/overlay/tooltip'

import { useMainValues } from './useMainValues'

/** How far below and after the pointer the note sits. */
const OFFSET = 14

/**
 * Forevector: while a branch is open, main's value of what it changed, said beside the pointer as
 * it rests on a Design panel section the selected layer changed in ("main: Neutral/900"), in a
 * tooltip's look. One listener on the panel finds the section by the name it gives itself; the
 * sections themselves are untouched.
 */
const store = useEditorStore()
const panels = useMessages('panels')
const t = useMessages('work/tasks')
const tooltip = useTooltipUI()
const changed = useMainValues(store)
const anchor = useTemplateRef<HTMLElement>('anchor')
const panel = shallowRef<HTMLElement | null>(null)
const tip = ref<{ text: string; x: number; y: number } | null>(null)

/** Each section's name, as it labels itself, and the property groups it edits. */
const sections = computed(
  () =>
    new Map<string, readonly PropertyGroup[]>([
      [panels.value.position, ['position']],
      [panels.value.layout, ['size', 'layout']],
      [panels.value.autoLayout, ['size', 'layout']],
      [panels.value.appearance, ['appearance']],
      [panels.value.typography, ['text']],
      [panels.value.fill, ['fill']],
      [panels.value.stroke, ['stroke']],
      [panels.value.effects, ['effect']]
    ])
)

function noteFor(target: EventTarget | null): string | null {
  if (changed.value.size === 0 || !(target instanceof Element)) return null
  const name = target.closest('section[aria-label]')?.getAttribute('aria-label')
  const groups = name ? sections.value.get(name) : undefined
  const [layer] = store.state.selectedIds
  if (!groups || !layer || store.state.selectedIds.size !== 1) return null
  const values = mainValuesIn(changed.value, layer, groups)
  if (values.length === 1) return t.value.mainValue({ value: values[0]?.value ?? '' })
  return values.map((entry) => t.value.mainValueOf(entry)).join('\n') || null
}

onMounted(() => {
  panel.value = anchor.value?.parentElement ?? null
})
useEventListener(panel, 'pointermove', (event: PointerEvent) => {
  const text = noteFor(event.target)
  tip.value = text ? { text, x: event.clientX + OFFSET, y: event.clientY + OFFSET } : null
})
useEventListener(panel, 'pointerleave', () => {
  tip.value = null
})
</script>

<template>
  <span ref="anchor" hidden />
  <Teleport to="body">
    <div
      v-if="tip"
      role="tooltip"
      data-test-id="design-main-value"
      :class="[tooltip.content, 'pointer-events-none fixed whitespace-pre-line']"
      :style="{ left: `${tip.x}px`, top: `${tip.y}px` }"
    >
      {{ tip.text }}
    </div>
  </Teleport>
</template>
