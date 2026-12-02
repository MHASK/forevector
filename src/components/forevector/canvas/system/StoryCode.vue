<script setup lang="ts">
/** A story's markup as Storybook's source block shows it: monospace, colored, with Copy. */
import { useClipboard } from '@vueuse/core'
import { computed } from 'vue'

import { fvMessages } from '@/app/forevector/messages'

import { SB_TEXT_BUTTON } from './story-ui'

const { code } = defineProps<{ code: string }>()
const t = fvMessages.system.story
const { copy, copied } = useClipboard({ legacy: true })

const TOKEN = /(<\/?[\w-]+)|([\w-:@.]+)(?==)|("[^"]*"|'[^']*')|(\/?>)/g
const COLORS = ['#569CD6', '#9CDCFE', '#CE9178', '#569CD6']

/** The markup cut into colored runs: tag names, attribute names, quoted values. */
const runs = computed(() => {
  const out: { text: string; color: string }[] = []
  let at = 0
  for (const match of code.matchAll(TOKEN)) {
    if (match.index > at) out.push({ text: code.slice(at, match.index), color: '' })
    const group = match.slice(1).findIndex(Boolean)
    out.push({ text: match[0], color: COLORS[group] ?? '' })
    at = match.index + match[0].length
  }
  if (at < code.length) out.push({ text: code.slice(at), color: '' })
  return out
})
</script>

<template>
  <div
    class="relative rounded-[0.25rem] bg-[#1B1C1D] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)]"
  >
    <pre
      class="overflow-auto p-5 pe-24 font-mono text-[0.8125rem] leading-[1.1875rem] text-[#C9CCCF]"
    ><code><span v-for="(run, index) in runs" :key="index" :style="run.color ? { color: run.color } : undefined">{{ run.text }}</span></code></pre>
    <button
      type="button"
      :class="[SB_TEXT_BUTTON, 'absolute inset-e-1.5 bottom-1.5 bg-[#222325]']"
      @click="copy(code)"
    >
      {{ copied ? t.copied : t.copyCode }}
    </button>
  </div>
</template>
