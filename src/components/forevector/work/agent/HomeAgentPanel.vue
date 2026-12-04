<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, nextTick, provide, shallowRef, useTemplateRef, watch } from 'vue'

import { formatShortcut } from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'

import { isConfigured } from '@/app/ai/chat/storage'
import { ASKS_ON_SCREEN } from '@/app/forevector/asks/placement'
import {
  homeChat,
  homeConversationKey,
  paneRun,
  showHomeConversation
} from '@/app/forevector/work/agent/home-chat'
import {
  AGENT_PANE_SHORTCUT,
  agentPaneFocus,
  setAgentPaneOpen
} from '@/app/forevector/work/agent/pane'
import { runConversation } from '@/app/forevector/work/agent/runs'
import { useHomeLocations } from '@/app/home/locations'
import { activeTab } from '@/app/tabs'
import AgentAsks from '@/components/forevector/asks/AgentAsks.vue'
import ChatConnectAI from '@/components/forevector/chat/ChatConnectAI.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import agentTheme from '@/theme/forevector/work/agent'

import HomeAgentChat from './HomeAgentChat.vue'

/**
 * Forevector: the agent beside Home, Aura's `HomeAuraPanel` (aura-shell
 * `components/home/HomeAuraPanel.tsx`): a slim header with the title, New chat and a way to fold
 * the pane away, over the chat, which draws itself. Home's chat is one per place Home shows (a
 * team's workspace, else this device); a run's conversation picked to read takes its place until
 * New chat. With no model set up, the pane offers to set one up.
 */
const t = useMessages('work/agent')
const styles = tv(agentTheme)()
const places = useHomeLocations()

const key = computed(() => {
  const own = places.workspaces.value.find((entry) => entry.role !== 'viewer' && !entry.public)
  return homeConversationKey(places.serverId.value ?? null, own?.id ?? null)
})
const project = computed(() => places.workspace.value?.name)
const home = computed(() => homeChat(key.value, () => ({ project: project.value })))
const instance = computed(() => {
  const run = paneRun.value ? runConversation(paneRun.value) : null
  return run ?? home.value
})
// An agent's question is a card in this chat, never a window (`asks/`). Home stays mounted behind
// a file's tab, so its cards are on screen only while Home is in front.
provide(
  ASKS_ON_SCREEN,
  computed(() => activeTab.value?.kind === 'home')
)
/** Bumped by New chat, so the panel starts over on the fresh conversation. */
const generation = shallowRef(0)

async function newChat() {
  showHomeConversation()
  await home.value.resetChat()
  generation.value++
}

const hideLabel = computed(() => `${t.value.hideAgent} (${formatShortcut(AGENT_PANE_SHORTCUT)})`)

// Every door to the agent puts the cursor in this pane's composer. The chat may still be loading
// when the door opens, so its field is looked for over a second.
const body = useTemplateRef<HTMLElement>('body')
const FOCUS_TRIES = 60
watch(agentPaneFocus, async () => {
  await nextTick()
  let tries = 0
  const tick = () => {
    const field = body.value?.querySelector<HTMLElement>('[contenteditable="true"], textarea')
    if (field) {
      field.focus()
      return
    }
    if (++tries < FOCUS_TRIES) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
})
</script>

<template>
  <aside :class="styles.panel()" data-test-id="home-agent-pane" :aria-label="t.agent">
    <div :class="styles.header()">
      <span :class="styles.title()">{{ t.agent }}</span>
      <span :class="styles.space()" />
      <Tip :label="t.newChatHint">
        <AppButton
          variant="ghost"
          size="xs"
          data-test-id="home-agent-new-chat"
          :disabled="!isConfigured"
          @click="newChat"
        >
          <icon-lucide-plus />
          {{ t.newChat }}
        </AppButton>
      </Tip>
      <IconButton
        size="xs"
        :label="hideLabel"
        data-test-id="home-agent-hide"
        @click="setAgentPaneOpen(false)"
      >
        <icon-lucide-panel-right-close data-direction="reading" />
      </IconButton>
    </div>
    <div ref="body" :class="styles.content()">
      <HomeAgentChat
        v-if="isConfigured"
        :key="`${instance.key}:${generation}`"
        :instance="instance"
      />
      <template v-else>
        <AgentAsks place="home" />
        <ChatConnectAI />
      </template>
    </div>
  </aside>
</template>
