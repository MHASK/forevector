<script setup lang="ts">
import { useTimeoutFn } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { shallowRef, watch } from 'vue'

import { SECOND_MS } from '@open-pencil/std/timing'

import { AGENT_SCAN_STILL, agentScanFrame } from '@/app/forevector/character/agent-scan'
import { agentScanTheme } from '@/theme/forevector/editor-character'

import AsciiArt from './AsciiArt.vue'
import TypedText from './TypedText.vue'

/** Each step's name stays at least this long, so quick steps do not flicker past unread. */
const CAPTION_HOLD_MS = 1.5 * SECOND_MS

/**
 * Forevector: the Agent scan, in place of a spinner while an agent works: something being drawn
 * resolves line by line, and under it the step the agent is on types in.
 */
const { caption } = defineProps<{ caption: string }>()
const ui = tv(agentScanTheme)()

const step = shallowRef(caption)
let since = performance.now()
const wait = shallowRef(0)
const { start, stop } = useTimeoutFn(
  () => {
    step.value = caption
    since = performance.now()
  },
  wait,
  { immediate: false }
)
watch(
  () => caption,
  (next) => {
    stop()
    const left = since + CAPTION_HOLD_MS - performance.now()
    if (left > 0) {
      wait.value = left
      start()
      return
    }
    step.value = next
    since = performance.now()
  }
)
</script>

<template>
  <div :class="ui.root()">
    <AsciiArt
      :class="ui.art()"
      :frame="agentScanFrame"
      :size="6.5"
      :label-size="10"
      :still="AGENT_SCAN_STILL"
    />
    <p :class="ui.caption()" role="status">
      <span :class="ui.prompt()" aria-hidden="true">›</span>
      <TypedText :key="step" :class="ui.step()" :text="step" cursor />
    </p>
  </div>
</template>
