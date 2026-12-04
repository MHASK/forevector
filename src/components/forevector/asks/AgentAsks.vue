<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useAgentAsks } from '@/app/forevector/asks/asks'
import { asksAt, inlineCalls, type AskPlace } from '@/app/forevector/asks/placement'
import { activeTab } from '@/app/tabs'
import type { TabKind } from '@/app/tabs/state'
import askTheme from '@/theme/forevector/asks/card'

import AgentAskCard from './AgentAskCard.vue'

/**
 * Forevector: the agents' questions a chat shows over its composer: those whose call no
 * transcript on screen shows: in the editor's chat while a file is in front, the canvas's chat
 * while an artboard canvas is, and Home's agent pane otherwise (`asks/placement.ts`). `front`
 * names what is in front where the active tab does not, as the web's canvas page, which has none.
 * Nothing here opens a panel or moves the view.
 */
const { place, front } = defineProps<{ place: AskPlace; front?: TabKind }>()

const t = useMessages('work/agent')
const styles = tv(askTheme)({ place })
const asks = useAgentAsks()
const shown = computed(() =>
  asksAt(place, {
    asks: asks.value,
    front: front ?? activeTab.value?.kind,
    inline: inlineCalls.value
  })
)
</script>

<template>
  <section
    v-if="shown.length"
    :class="styles.list()"
    :aria-label="t.asksWaiting(shown.length)"
    data-test-id="agent-asks"
    :data-place="place"
  >
    <AgentAskCard v-for="ask in shown" :key="ask.key" :ask="ask" />
  </section>
</template>
