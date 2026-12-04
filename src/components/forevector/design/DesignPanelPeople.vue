<script setup lang="ts">
import { computed, watch } from 'vue'

import { isCloudBinding } from '@/app/cloud/integration'
import { cloudShareOpen } from '@/app/cloud/sharing/dialog'
import { useEditorStore } from '@/app/editor/active-store'
import { shareAsked } from '@/app/forevector/reviews/share'
import { CloudShareButton } from '@/components/cloud/integration'
import CollabSharePopover from '@/components/collab-panel/CollabSharePopover.vue'
import { provideCollabPanel } from '@/components/collab-panel/context'
import PresenceAvatars from '@/components/collab-panel/PresenceAvatars.vue'
import DesignPanelAgentFaces from '@/components/forevector/design/DesignPanelAgentFaces.vue'
import VoiceCallControl from '@/components/voice-call/VoiceCallControl.vue'

/**
 * Forevector: the right panel's top row, as the measured top bar's (panel-spec § 18a): your own
 * face first, then the other people in the file, overlapping, and Share at the end. Pointing at
 * your face names you; leaving a room is in Share's popover. Cloud documents share through their
 * server, the rest through a peer-to-peer room. Your own agents at work show here too, so you can
 * see where they are and follow them. The panel's header opens Share too (`reviews/share.ts`).
 */
const collab = provideCollabPanel()
const store = useEditorStore()
const cloud = computed(() => isCloudBinding(store.getStorageBinding()))
watch(shareAsked, () => {
  if (cloud.value) cloudShareOpen.value = true
  else collab.popoverOpen = true
})
</script>

<template>
  <div class="flex min-w-0 flex-1 items-center gap-2">
    <PresenceAvatars
      size="xs"
      :self-menu="false"
      :rows="collab.presenceRows"
      :following="collab.following"
      :connected="collab.state.status === 'live'"
      @follow="collab.follow"
    />
    <DesignPanelAgentFaces
      :following="collab.following"
      :owner="collab.presenceRows[0]"
      @follow="collab.follow"
    />
    <VoiceCallControl v-if="collab.state.inRoom" :people="collab.callRows" />
    <div class="flex-1" />
    <CloudShareButton v-if="cloud" />
    <CollabSharePopover v-else />
  </div>
</template>
