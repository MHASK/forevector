<script setup lang="ts">
/**
 * One request and what came of it. The request is a bubble on the right, under the layer it
 * pointed at; the run is one status line; the answer is plain text, its artboards chips that
 * select them; an error says so with the log to copy; and the turn ends with the files it edited.
 */
import { useClipboard } from '@vueuse/core'
import { computed } from 'vue'

import {
  BOARD_MENTION,
  boardMentionPlugin,
  codeBoards
} from '@/app/forevector/canvas/brand/mentions'
import type { AgentRun } from '@/app/forevector/canvas/brand/runs'
import { editedFiles, transcript } from '@/app/forevector/canvas/brand/transcript'
import { boardSpec } from '@/app/forevector/canvas/state'
import { fvMessages } from '@/app/forevector/messages'
import MarkdownContent from '@/components/markdown/MarkdownContent.vue'

import { AGENT_CHIP, AGENT_META } from './agent-ui'
import AgentMention from './AgentMention.vue'
import AgentStatus from './AgentStatus.vue'

const { run } = defineProps<{ run: AgentRun }>()
const t = fvMessages.agent

const isBoard = (name: string) => boardSpec(name) !== null
const components = { [BOARD_MENTION]: AgentMention }
const plugins = [boardMentionPlugin({ isBoard })]

const answer = computed(() =>
  codeBoards(
    transcript(run.lines)
      .flatMap((block) => (block.kind === 'text' ? [block.text] : []))
      .join('\n\n'),
    isBoard
  )
)
const edited = computed(() => (run.status === 'running' ? [] : editedFiles(run.lines)))

const { copy, copied } = useClipboard()
</script>

<template>
  <article class="mb-3.5 flex flex-col gap-1.5">
    <div class="flex flex-col items-end gap-1">
      <span v-if="run.target" :class="AGENT_CHIP">
        <icon-lucide-hash class="size-3 shrink-0" aria-hidden="true" />
        <span class="truncate">{{ run.target }}</span>
      </span>
      <p
        class="w-fit max-w-[85%] rounded-[0.5rem] border border-white/[0.12] bg-[#383838] px-3 py-2 text-[0.8125rem] leading-[1.3rem] break-words whitespace-pre-wrap text-white/90"
      >
        {{ run.request }}
      </p>
    </div>
    <AgentStatus :run="run" />
    <MarkdownContent
      v-if="answer"
      :content="answer"
      :mode="run.status === 'running' ? 'streaming' : 'static'"
      :components="components"
      :plugins="plugins"
      class="text-[0.8125rem] leading-[1.34rem] text-white/80"
    />
    <div v-if="run.status === 'failed'" :class="[AGENT_META, 'flex flex-wrap items-center gap-2']">
      <icon-lucide-triangle-alert class="size-3.5 shrink-0" aria-hidden="true" />
      <span class="min-w-0 flex-1">
        {{ run.error ?? t.failed }}
        <template v-if="run.code !== undefined"> ({{ t.exitCode(run.code) }})</template>
      </span>
      <button
        v-if="run.log.length > 0"
        type="button"
        class="h-6 rounded-[0.375rem] px-1.5 hover:bg-white/10 hover:text-white/90"
        @click="copy(run.log.join('\n'))"
      >
        {{ copied ? fvMessages.system.story.copied : t.copyLog }}
      </button>
    </div>
    <p v-if="edited.length > 0" :class="[AGENT_META, 'flex flex-wrap items-center gap-1']">
      {{ t.edited }}
      <template v-for="file in edited" :key="file">
        <AgentMention v-if="isBoard(file)" :board="file" />
        <span v-else class="truncate">{{ file }}</span>
      </template>
    </p>
  </article>
</template>
