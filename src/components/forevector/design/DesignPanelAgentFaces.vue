<script setup lang="ts">
import { HoverCardContent, HoverCardPortal, HoverCardRoot, HoverCardTrigger } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useActiveEditorStoreRef } from '@/app/editor/active-store'
import { agentLogo } from '@/app/forevector/ai/agent-logo'
import { agentPage, localAgentColor, presenceOf } from '@/app/presence/registry'
import type { FollowTarget } from '@/app/presence/types'
import AgentLogo from '@/components/forevector/ai/AgentLogo.vue'
import { agentFaceCard } from '@/components/forevector/presence/agent-face'
import { useFollowCard } from '@/components/forevector/presence/follow-card'
import PersonAvatar from '@/components/presence/PersonAvatar.vue'
import PresenceList from '@/components/presence/PresenceList.vue'
import { isFollowing, type PresencePersonRow } from '@/components/presence/rows'
import presenceAvatarsTheme from '@/theme/collaboration/presence-avatars'

/**
 * Forevector: our own agents at work, among the faces at the start of the right panel's top row.
 * An agent works in a view of its own and never moves yours; its face says where it is, and a
 * click follows it, as a teammate's face does, until you move, press Escape, or click it again.
 */
const { following, owner } = defineProps<{
  following: FollowTarget | null
  /** You, whose agents these are, as the card names you above them. */
  owner: PresencePersonRow
}>()
const emit = defineEmits<{ follow: [target: FollowTarget | null] }>()

const messages = useMessages('collaboration')
const ui = tv(presenceAvatarsTheme)({ size: 'xs' })
const storeRef = useActiveEditorStoreRef()

const faces = computed(() => {
  const store = storeRef.value
  if (!store) return []
  return presenceOf(store).agents.value.flatMap((agent) => {
    const target: FollowTarget = { kind: 'agent', agentId: agent.id }
    // A resting agent you follow keeps its face, so a click on it still stops following.
    const pageId = agentPage(agent) ?? (isFollowing(following, target) ? agent.pageId : undefined)
    if (!pageId) return []
    const color = localAgentColor(store, agent.id)
    return [
      {
        id: agent.id,
        name: agent.name,
        color,
        logo: agentLogo(agent),
        target,
        following: isFollowing(following, target),
        card: agentFaceCard(owner, agent.id, color, store.graph.getNode(pageId)?.name)
      }
    ]
  })
})

const card = useFollowCard<string>((target) => emit('follow', target))

function toggle(target: FollowTarget, followed: boolean) {
  card.follow(followed ? null : target)
}
</script>

<template>
  <div v-if="faces.length" class="flex items-center gap-1" data-test-id="agent-faces">
    <HoverCardRoot
      v-for="face in faces"
      :key="face.id"
      :open="card.isOpen(face.id)"
      :open-delay="250"
      :close-delay="150"
      @update:open="card.setOpen(face.id, $event)"
    >
      <HoverCardTrigger as-child>
        <button
          type="button"
          data-test-id="agent-face"
          :data-following="face.following || undefined"
          :aria-label="
            face.following
              ? messages.stopFollowing({ name: face.name })
              : messages.follow({ name: face.name })
          "
          :class="ui.trigger()"
          @click="toggle(face.target, face.following)"
        >
          <PersonAvatar
            size="xs"
            :name="face.name"
            :color="face.color"
            :following="face.following"
            interactive
          >
            <AgentLogo :logo="face.logo" class="size-3" />
          </PersonAvatar>
        </button>
      </HoverCardTrigger>
      <HoverCardPortal>
        <HoverCardContent
          data-test-id="agent-face-card"
          :class="ui.card()"
          :side-offset="8"
          align="end"
        >
          <PresenceList :rows="face.card" :following="following" @follow="card.follow($event)" />
        </HoverCardContent>
      </HoverCardPortal>
    </HoverCardRoot>
  </div>
</template>
