<script setup lang="ts">
/**
 * A run's one status line under its request. While the agent works it names what it is doing
 * now ("Editing"), shimmering; once done it names what it did ("Reading, Editing") and opens to
 * the files and searches each step worked on.
 */
import { compact, uniq } from 'es-toolkit'
import { computed, shallowRef } from 'vue'

import type { AgentRun } from '@/app/forevector/canvas/brand/runs'
import { transcript } from '@/app/forevector/canvas/brand/transcript'
import { fvMessages } from '@/app/forevector/messages'

import { AGENT_META } from './agent-ui'

const { run } = defineProps<{ run: AgentRun }>()
const t = fvMessages.agent

const open = shallowRef(false)
const calls = computed(() =>
  transcript(run.lines).flatMap((block) => (block.kind === 'steps' ? block.calls : []))
)
const label = computed(() => uniq(calls.value.map((call) => call.verb)).join(', '))
const verb = computed(() => calls.value.at(-1)?.verb ?? t.working)

const SHIMMER =
  'animate-[fv-shimmer_1.6s_linear_infinite] bg-[linear-gradient(90deg,rgb(255_255_255/0.45)_35%,rgb(255_255_255/0.95)_50%,rgb(255_255_255/0.45)_65%)] bg-[length:200%_100%] bg-clip-text text-transparent motion-reduce:animate-none'
</script>

<template>
  <div v-if="run.status === 'running'" :class="[AGENT_META, 'flex h-6 items-center']" role="status">
    <span :class="SHIMMER">{{ verb }}</span>
  </div>
  <p v-else-if="run.status === 'stopped'" :class="[AGENT_META, 'flex h-6 items-center']">
    {{ t.stopped }}
  </p>
  <div v-else-if="calls.length > 0">
    <button
      type="button"
      :class="[
        AGENT_META,
        'flex h-6 max-w-full items-center gap-1 rounded-[0.3125rem] hover:text-white/90'
      ]"
      :aria-expanded="open"
      @click="open = !open"
    >
      <span class="truncate">{{ label }}</span>
      <icon-lucide-chevron-down
        class="size-3 shrink-0 transition-transform"
        :class="open && 'rotate-180'"
        aria-hidden="true"
      />
    </button>
    <ul v-if="open" class="pb-1">
      <li
        v-for="(call, index) in calls"
        :key="index"
        class="truncate py-[0.1875rem] text-[0.75rem] leading-4 text-white/60"
      >
        {{ compact([call.verb, call.target]).join(': ') }}
      </li>
    </ul>
  </div>
</template>
