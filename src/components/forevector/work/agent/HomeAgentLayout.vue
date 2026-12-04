<script setup lang="ts">
import { useElementSize, useEventListener } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, onBeforeUnmount, onMounted, useTemplateRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  AGENT_PANE_BODY_MIN,
  AGENT_PANE_MAX,
  AGENT_PANE_MIN,
  agentPaneShown,
  agentPaneWidth,
  clampSize,
  fitMax,
  paneKeyWidth,
  setAgentPaneWidth,
  trackAgentPaneLayout
} from '@/app/forevector/work/agent/pane'
import agentTheme from '@/theme/forevector/work/agent'

import HomeAgentPanel from './HomeAgentPanel.vue'

/**
 * Forevector: Home's list with the agent docked at its end, Aura's `HomeAuraLayout` (aura-shell
 * `components/home/HomeAuraLayout.tsx`): the list keeps the room it needs (360) and the pane takes
 * a width that can be dragged (320 to 720), bounded against the row it sits in, so a narrow
 * window never squeezes the list to a sliver. The divider is Aura's `PaneResizer`
 * (`components/ui/resizable.tsx`:90-190): dragged, or moved with the arrow keys, Home and End.
 * `shown` is whether the pane may show here; whether it is open is the pane's own state.
 */
const { shown = false } = defineProps<{ shown?: boolean }>()

defineSlots<{ default(): unknown }>()

const t = useMessages('work/agent')
const styles = tv(agentTheme)()

const row = useTemplateRef<HTMLElement>('row')
const { width: rowWidth } = useElementSize(row)
const max = computed(() =>
  fitMax(rowWidth.value, AGENT_PANE_BODY_MIN, AGENT_PANE_MIN, AGENT_PANE_MAX)
)
const width = computed(() => clampSize(agentPaneWidth.value, AGENT_PANE_MIN, max.value))
const paneShown = computed(() => shown && agentPaneShown.value)

let untrack: (() => void) | null = null
onMounted(() => {
  if (shown) untrack = trackAgentPaneLayout()
})
onBeforeUnmount(() => untrack?.())

/** In a mirrored layout the pane is on the left, and the arrows and the drag swap. */
function mirrored(): boolean {
  return row.value ? getComputedStyle(row.value).direction === 'rtl' : false
}

function onPointerDown(event: PointerEvent) {
  event.preventDefault()
  const start = event.clientX
  const startWidth = width.value
  const rtl = mirrored()
  const body = document.body
  const stops: (() => void)[] = []
  const end = () => {
    for (const stop of stops) stop()
    body.style.cursor = ''
    body.style.userSelect = ''
  }
  body.style.cursor = 'col-resize'
  // Without this a drag across the list selects every name it crosses.
  body.style.userSelect = 'none'
  stops.push(
    useEventListener(window, 'pointermove', (move: PointerEvent) => {
      const delta = move.clientX - start
      // The pane is on the trailing edge: dragging its edge toward the list widens it.
      setAgentPaneWidth(
        clampSize(rtl ? startWidth + delta : startWidth - delta, AGENT_PANE_MIN, max.value)
      )
    }),
    useEventListener(window, 'pointerup', end),
    useEventListener(window, 'pointercancel', end)
  )
}

function onKeyDown(event: KeyboardEvent) {
  const next = paneKeyWidth(
    event.key,
    event.shiftKey,
    width.value,
    AGENT_PANE_MIN,
    max.value,
    mirrored()
  )
  if (next === null) return
  event.preventDefault()
  setAgentPaneWidth(next)
}
</script>

<template>
  <div ref="row" data-test-id="home-agent-row" :class="styles.row()">
    <div :class="styles.body()"><slot /></div>
    <template v-if="paneShown">
      <div
        role="separator"
        aria-orientation="vertical"
        :aria-label="t.resizeAgent"
        :aria-valuenow="Math.round(width)"
        :aria-valuemin="AGENT_PANE_MIN"
        :aria-valuemax="max"
        tabindex="0"
        data-test-id="home-agent-resizer"
        :class="styles.resizer()"
        @pointerdown="onPointerDown"
        @keydown="onKeyDown"
      />
      <div :class="styles.pane()" :style="{ inlineSize: `${width}px` }">
        <HomeAgentPanel />
      </div>
    </template>
  </div>
</template>
