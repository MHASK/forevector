<script setup lang="ts">
import { provideChatInstance, type AIChatInstance } from '@/app/ai/chat/instance'
import ChatPanel from '@/components/chat/ChatPanel.vue'

/**
 * Forevector: the chat panel on one chat instance: Home's own, or a run's conversation picked to
 * read, as Aura's panel hosts `ManagerSurface` on the conversation it shows.
 */
const { instance } = defineProps<{ instance: AIChatInstance }>()

provideChatInstance(instance)
</script>

<template>
  <ChatPanel />
</template>
