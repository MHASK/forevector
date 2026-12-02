<script setup lang="ts">
/**
 * What on the canvas breaks the design system: colors off the palette, type outside the text
 * styles, component states not drawn. Grouped by artboard. Show selects one on the canvas; Fix
 * hands one, or every issue of an artboard, to the design agent.
 */
import { computed, nextTick } from 'vue'

import { type Finding } from '@/app/forevector/canvas/brand/lint'
import { agentDraft } from '@/app/forevector/canvas/brand/store'
import { findings } from '@/app/forevector/canvas/brand/system'
import { checkFilter } from '@/app/forevector/canvas/checks'
import { leftView, showChat } from '@/app/forevector/canvas/layout'
import { boardSpec, select, zoomToSelection } from '@/app/forevector/canvas/state'
import { fvMessages } from '@/app/forevector/messages'

import { BUTTON } from '../system/ui'

const t = fvMessages.checksView

const shown = computed(() =>
  checkFilter.value === 'all'
    ? findings.value
    : findings.value.filter((finding) => finding.kind === checkFilter.value)
)
const byBoard = computed(() => {
  const groups = new Map<string, Finding[]>()
  for (const finding of shown.value) {
    const key = finding.board ?? ''
    groups.set(key, [...(groups.get(key) ?? []), finding])
  }
  return [...groups].map(([board, list]) => ({
    board,
    title: board ? (boardSpec(board)?.title ?? board) : 'Design system',
    list
  }))
})
const heading = computed(() =>
  checkFilter.value === 'all' ? t.all : t.kinds[checkFilter.value as keyof typeof t.kinds]
)

async function show(finding: Finding) {
  if (!finding.board) return
  leftView.value = 'file'
  select(finding.board, finding.element)
  await nextTick()
  zoomToSelection()
}

function fix(list: Finding[]) {
  const first = list[0]
  if (!first) return
  if (first.board) select(first.board, first.element)
  const lines = list.map(
    (finding) => `- ${finding.message}${finding.suggestion ? ` Use: ${finding.suggestion}.` : ''}`
  )
  agentDraft.value = {
    kind: 'design',
    text: `Fix these so they follow the design system:\n${lines.join('\n')}`
  }
  showChat()
}
</script>

<template>
  <section
    class="absolute inset-0 z-30 flex flex-col bg-[#2c2c2c] text-white/90"
    :aria-label="t.title"
  >
    <header class="flex h-10 shrink-0 items-center gap-2 border-b border-[#444] ps-4 pe-2">
      <h2 class="text-[0.75rem] font-semibold text-white">{{ heading }}</h2>
      <span class="text-[0.75rem] text-white/45 tabular-nums">{{ shown.length }}</span>
    </header>
    <div class="min-h-0 flex-1 overflow-auto">
      <p v-if="shown.length === 0" class="px-4 py-10 text-center text-[0.6875rem] text-white/50">
        Nothing on the canvas breaks the design system.
      </p>
      <section v-for="group in byBoard" :key="group.board" :aria-label="group.title">
        <header
          class="sticky top-0 z-10 flex h-10 items-center gap-2 border-b border-[#444] bg-[#2c2c2c] ps-4 pe-2"
        >
          <h3 class="min-w-0 truncate text-[0.6875rem] font-semibold text-white">
            {{ group.title }}
          </h3>
          <span class="text-[0.6875rem] text-white/45 tabular-nums">{{ group.list.length }}</span>
          <button type="button" :class="[BUTTON, 'ms-auto']" @click="fix(group.list)">
            Fix all with agent
          </button>
        </header>
        <ul>
          <li
            v-for="finding in group.list"
            :key="finding.id"
            class="group/finding flex min-h-10 items-center gap-3 border-b border-white/[0.06] py-2 ps-4 pe-2"
          >
            <span class="min-w-0 flex-1 text-[0.6875rem] leading-4 text-white">
              {{ finding.message }}
            </span>
            <span
              v-if="finding.suggestion"
              class="max-w-[16rem] shrink-0 truncate text-[0.6875rem] text-white/50"
            >
              Use {{ finding.suggestion }}
            </span>
            <div
              class="flex shrink-0 items-center gap-1 opacity-0 group-focus-within/finding:opacity-100 group-hover/finding:opacity-100"
            >
              <button v-if="finding.board" type="button" :class="BUTTON" @click="show(finding)">
                Show
              </button>
              <button type="button" :class="BUTTON" @click="fix([finding])">Fix</button>
            </div>
          </li>
        </ul>
      </section>
    </div>
  </section>
</template>
