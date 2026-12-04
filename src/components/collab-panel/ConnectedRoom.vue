<script setup lang="ts">
import { tv } from 'tailwind-variants'

import { useCollabPanelContext } from '@/components/collab-panel/context'
import { useRoomActions } from '@/components/collab-room/useRoomActions'
import RoomLinkAccess from '@/components/forevector/share/RoomLinkAccess.vue'
import RoomAgentSession from '@/components/forevector/teammates/RoomAgentSession.vue'
import sharePopoverTheme from '@/theme/forevector/share-popover'

const collab = useCollabPanelContext()
const room = useRoomActions()
const ui = tv(sharePopoverTheme)()
</script>

<template>
  <!-- Forevector: the measured Share frame, the access field over Copy link and a footnote line,
       which holds the desktop handoff and Leave room. Your name is set in Settings. -->
  <RoomLinkAccess :room-id="collab.state.roomId" />

  <p :class="ui.footnote()">
    <template v-if="room.desktopLink.value">
      <a :href="room.desktopLink.value" :class="ui.action()" data-test-id="collab-open-desktop">
        {{ collab.messages.openInDesktopApp }}
      </a>
      <template v-if="room.downloadURL.value">
        <span aria-hidden="true">·</span>
        <a
          :href="room.downloadURL.value"
          target="_blank"
          rel="noopener noreferrer"
          :class="ui.action()"
          data-test-id="collab-download-desktop"
        >
          {{ collab.messages.downloadDesktopApp }}
        </a>
      </template>
    </template>
    <button
      type="button"
      :class="[ui.action(), 'ms-auto']"
      data-test-id="collab-leave"
      @click="collab.disconnect"
    >
      {{ collab.messages.leaveRoom }}
    </button>
  </p>

  <!-- Forevector: an agent session shared with the room, which everyone reads and prompts. -->
  <RoomAgentSession />
</template>
