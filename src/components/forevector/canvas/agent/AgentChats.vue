<script setup lang="ts">
/**
 * The chats of this session, behind the chat's back arrow: newest first, grouped by day, each
 * row its title, the first request and when it started. A row opens its chat; + starts one.
 */
import { computed } from 'vue'

import { chatId, chats, newChat, openChat } from '@/app/forevector/canvas/brand/runs'
import { fvMessages } from '@/app/forevector/messages'
import RelativeTime from '@/components/date/RelativeTime.vue'
import Tip from '@/components/ui/overlay/Tip.vue'

import { AGENT_ICON_BUTTON } from './agent-ui'

const emit = defineEmits<{ close: [] }>()
const t = fvMessages.agent

const groups = computed(() => {
  const today = new Date().toDateString()
  const sections = [
    { label: t.today, chats: chats.value.filter((chat) => chat.started.toDateString() === today) },
    { label: t.earlier, chats: chats.value.filter((chat) => chat.started.toDateString() !== today) }
  ]
  return sections.filter((section) => section.chats.length > 0)
})

function choose(id: number | null) {
  if (id === null) newChat()
  else openChat(id)
  emit('close')
}
</script>

<template>
  <header class="flex h-10 shrink-0 items-center gap-1 ps-4 pe-2">
    <h2 class="min-w-0 flex-1 truncate text-[0.8125rem] leading-[1.375rem] font-[550] text-white">
      {{ t.chats }}
    </h2>
    <Tip as-child :label="t.newChat">
      <button
        type="button"
        :class="AGENT_ICON_BUTTON"
        :aria-label="t.newChat"
        @click="choose(null)"
      >
        <icon-lucide-plus class="size-4" />
      </button>
    </Tip>
  </header>
  <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
    <p v-if="groups.length === 0" class="px-2 pt-2 text-[0.75rem] text-white/60">{{ t.noChats }}</p>
    <section v-for="group in groups" :key="group.label">
      <h3 class="px-2 pt-3 pb-1 text-[0.6875rem] leading-4 font-medium text-white/60">
        {{ group.label }}
      </h3>
      <button
        v-for="chat in group.chats"
        :key="chat.id"
        type="button"
        class="flex w-full flex-col gap-0.5 rounded-[0.3125rem] px-2 py-2 text-start hover:bg-white/[0.06]"
        :class="chat.id === chatId && 'bg-white/[0.06]'"
        @click="choose(chat.id)"
      >
        <span class="flex w-full items-baseline gap-2">
          <span class="min-w-0 flex-1 truncate text-[0.8125rem] leading-5 font-[550] text-white">
            {{ chat.title }}
          </span>
          <RelativeTime
            :at="chat.started.toISOString()"
            class="shrink-0 text-[0.6875rem] text-white/40"
          />
        </span>
        <span
          v-if="chat.runs[0] && chat.runs[0].request !== chat.title"
          class="line-clamp-2 text-[0.6875rem] leading-4 text-white/60"
        >
          {{ chat.runs[0].request }}
        </span>
      </button>
    </section>
  </div>
</template>
