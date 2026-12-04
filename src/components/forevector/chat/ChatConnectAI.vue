<script setup lang="ts">
import { useMessages } from '@open-pencil/vue/i18n'

import AIConnect from '@/components/forevector/ai/AIConnect.vue'
import EmptyState from '@/components/forevector/character/EmptyState.vue'

/**
 * Forevector: the agent chat with nothing connected (the board "Agent chat, no AI connected"): the
 * dino holding the unplugged cable, what to do, and the connect rows in place, so the file stays in
 * view and nothing opens over it. Once one connects, the chat takes its place.
 */
const t = useMessages('ai/connect')
</script>

<template>
  <div
    class="flex min-h-0 flex-1 flex-col justify-center overflow-y-auto"
    data-test-id="provider-setup"
  >
    <EmptyState class="pb-4" :heading="t.chatTitle" :detail="t.chatDescription">
    </EmptyState>
    <div class="w-full px-4 pb-6">
      <AIConnect variant="chat">
        <template #header="{ title, description }">
          <header class="flex flex-col gap-1">
            <h3 class="m-0 text-[0.8125rem] leading-5 font-medium text-surface">{{ title }}</h3>
            <p class="m-0 text-xs leading-4 text-muted">{{ description }}</p>
          </header>
        </template>
      </AIConnect>
    </div>
  </div>
</template>
