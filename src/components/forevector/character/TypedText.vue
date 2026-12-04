<script setup lang="ts">
import { useRafFn } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, h, shallowRef, watch } from 'vue'

import { SECOND_MS } from '@open-pencil/std/timing'

import { animationsEnabled } from '@/app/shell/motion'
import { typedTextTheme } from '@/theme/forevector/editor-character'

/**
 * Forevector: a line an agent writes, typed in at reading speed with a block cursor. The whole
 * text is in the page from the start, the part not typed yet unseen, so nothing that reads it
 * waits, and the line never reflows. Text that is not `typing`, or any text under reduced motion,
 * shows whole at once. `cursor` keeps the block after the text, blinking once all of it is typed,
 * for a step still at work.
 */
const {
  text,
  typing = true,
  cursor = false,
  cps = 30
} = defineProps<{ text: string; typing?: boolean; cursor?: boolean; cps?: number }>()

const ui = tv(typedTextTheme)()
const typesIn = () => typing && animationsEnabled.value
let progress = typesIn() ? 0 : text.length
const shown = shallowRef(progress)

const { pause, resume } = useRafFn(
  ({ delta }) => {
    progress = Math.min(text.length, progress + (delta / SECOND_MS) * cps)
    shown.value = Math.floor(progress)
    if (shown.value >= text.length) pause()
  },
  { immediate: false }
)

watch(
  () => [text, typesIn()] as const,
  ([, types]) => {
    progress = types ? Math.min(progress, text.length) : text.length
    shown.value = Math.floor(progress)
    if (shown.value < text.length) resume()
    else pause()
  },
  { immediate: true }
)

const waiting = computed(() => shown.value >= text.length)

// Drawn by hand so no template whitespace lands between the typed text and the cursor.
function Line() {
  return [
    text.slice(0, shown.value),
    cursor
      ? h('span', { class: ui.cursor(), 'data-waiting': waiting.value, 'aria-hidden': 'true' })
      : null,
    shown.value < text.length ? h('span', { class: ui.rest() }, text.slice(shown.value)) : null
  ]
}
</script>

<template>
  <span data-slot="typed-text"><Line /></span>
</template>
