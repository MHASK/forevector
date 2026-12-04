<script setup lang="ts">
import { tv } from 'tailwind-variants'

import { openSettingsDialog } from '@/app/settings/dialog'
import { useCollabPanelContext } from '@/components/collab-panel/context'
import AppInput from '@/components/ui/input/AppInput.vue'
import sharePopoverTheme from '@/theme/forevector/share-popover'

const collab = useCollabPanelContext()
const ui = tv(sharePopoverTheme)()
const JOIN_ERROR_ID = 'collab-join-error'
</script>

<template>
  <!-- Forevector: before a room, Share's frame holds Share live as its high-contrast button, then
       a field to join a room by its link, and a footnote when there is something to say. -->
  <button
    type="button"
    :class="ui.strong()"
    data-test-id="collab-share-file"
    :disabled="collab.liveSharingNotSetUp"
    @click="collab.share"
  >
    {{ collab.messages.shareThisFile }}
  </button>

  <div :class="ui.joinRow()">
    <div class="relative min-w-0 flex-1">
      <span :class="ui.fieldIcon()" aria-hidden="true"><icon-lucide-link /></span>
      <AppInput
        v-model="collab.joinInput"
        tone="panel"
        size="md"
        :class="ui.joinField()"
        data-test-id="collab-join-input"
        :placeholder="collab.messages.pasteRoomLinkOrId"
        :aria-label="collab.messages.pasteRoomLinkOrId"
        :state="collab.joinError ? 'invalid' : 'idle'"
        :aria-invalid="collab.joinError"
        :aria-describedby="collab.joinError ? JOIN_ERROR_ID : undefined"
        @update:model-value="collab.clearJoinError"
        @enter="collab.join"
      />
    </div>
    <button
      type="button"
      :class="ui.control()"
      data-test-id="collab-join-room-button"
      :disabled="!collab.joinInput.trim() || collab.liveSharingNotSetUp"
      @click="collab.join"
    >
      {{ collab.messages.join }}
    </button>
  </div>

  <p
    v-if="collab.joinError"
    :id="JOIN_ERROR_ID"
    data-test-id="collab-join-error"
    :class="ui.footnote({ class: 'text-error' })"
    role="alert"
  >
    {{ collab.messages.invalidRoomLink }}
  </p>
  <p
    v-else-if="collab.liveSharingNotSetUp"
    :class="ui.footnote()"
    data-test-id="live-sharing-not-set-up"
  >
    <span class="min-w-0 truncate">{{ collab.messages.liveSharingNotSetUp }}</span>
    <button
      type="button"
      :class="[ui.action(), 'ms-auto']"
      data-test-id="live-sharing-open-settings"
      @click="openSettingsDialog('general')"
    >
      {{ collab.messages.liveSharingSettings }}
    </button>
  </p>
</template>
