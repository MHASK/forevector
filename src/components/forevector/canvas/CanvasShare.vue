<script setup lang="ts">
/**
 * The top bar's right end, as Figma's: the people in the canvas's live room, then Share.
 *
 * A canvas on a team server shares as any team file does: Share opens the team's share dialog
 * (people, roles, link access), and the canvas is live for everyone who opens it. A canvas that
 * is not on a team server yet is saved to one first, when this app is signed in to one; with no
 * team server, Share offers a live link that puts the canvas into a peer-to-peer room, so
 * whoever opens it edits along.
 */
import { PopoverAnchor, PopoverContent, PopoverPortal } from 'reka-ui'
import { computed, shallowRef } from 'vue'

import { CLOUD_INCLUDED, cloudCanvasDestinations } from '@/app/cloud/integration'
import { useCollabIdentity } from '@/app/collab/identity'
import { peerTransportSource } from '@/app/collab/transport'
import {
  cloudCanvas,
  cloudCanvasLink,
  cloudCanvasSaveOpen,
  cloudCanvasShareOpen,
  saveCanvasToTeam
} from '@/app/forevector/canvas/cloud'
import { liveJoining, liveLink, liveRoom, startLive, stopLive } from '@/app/forevector/canvas/live'
import { livePeers } from '@/app/forevector/canvas/presence'
import { project, projectError } from '@/app/forevector/canvas/state'
import { fvMessages } from '@/app/forevector/messages'
import { toast } from '@/app/shell/ui'
import { CloudDocumentShareDialog, CloudSaveToTeamDialog } from '@/components/cloud/integration'
import AvatarStack from '@/components/presence/AvatarStack.vue'
import PersonAvatar from '@/components/presence/PersonAvatar.vue'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'

const t = fvMessages.live
const identity = useCollabIdentity()
const cls = usePopoverUI({ content: 'z-50 w-80 p-0' })
const open = shallowRef(false)
const unavailable = shallowRef(false)

const people = computed(() =>
  livePeers.value.map((peer) => ({ name: peer.name, color: peer.color, agents: [] }))
)

const saving = shallowRef(false)
const saveError = shallowRef<string | null>(null)

async function share() {
  if (cloudCanvas.value) {
    cloudCanvasShareOpen.value = true
    return
  }
  const teams = CLOUD_INCLUDED ? await cloudCanvasDestinations().catch(() => []) : []
  if (teams.length > 0) {
    saveError.value = null
    cloudCanvasSaveOpen.value = true
  } else open.value = true
}

/** Saves the canvas to the team picked, then shows who has it, as Figma does after a move. */
async function saveToTeam(target: Parameters<typeof saveCanvasToTeam>[0]) {
  saving.value = true
  const session = await saveCanvasToTeam(target)
  saving.value = false
  if (!session) {
    saveError.value = projectError.value
    projectError.value = null
    return
  }
  cloudCanvasSaveOpen.value = false
  cloudCanvasShareOpen.value = true
}

async function copyLink() {
  if (!liveRoom.value) {
    unavailable.value = (await peerTransportSource()) === null
    if (unavailable.value) return
    startLive()
  }
  const room = liveRoom.value
  if (!room) return
  await navigator.clipboard?.writeText(liveLink(room.id)).catch(() => undefined)
  toast.info(t.linkCopied)
}
</script>

<template>
  <div class="ms-auto flex items-center gap-2">
    <AvatarStack
      v-if="people.length > 0"
      :people="people"
      :label="people.map((p) => p.name).join(', ')"
    />
    <span v-if="liveJoining" class="text-[0.6875rem] text-white/50">{{ t.joining }}</span>
    <AppPopoverRoot v-model:open="open">
      <PopoverAnchor as-child>
        <button
          type="button"
          data-test-id="canvas-share"
          class="h-6 rounded-[0.3125rem] bg-[#0d99ff] px-2 text-[0.6875rem] leading-4 font-[550] text-white hover:bg-[#0c8ce9] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white"
          @click="share"
        >
          {{ t.share }}
        </button>
      </PopoverAnchor>
      <PopoverPortal>
        <PopoverContent
          :class="cls.content"
          :side-offset="8"
          side="bottom"
          align="end"
          @open-auto-focus.prevent
        >
          <div class="flex h-12 items-center px-4 text-[0.8125rem] leading-5 font-[550] text-white">
            {{ t.title }}
          </div>
          <div class="border-t border-white/10 px-4 py-3">
            <ul class="flex flex-col gap-2">
              <li class="flex h-6 items-center gap-2 text-[0.6875rem] text-white">
                <PersonAvatar :name="identity.name.value" :color="identity.color" />
                <span class="min-w-0 truncate">{{ identity.name.value }}</span>
                <span class="text-white/50">({{ t.you }})</span>
              </li>
              <li
                v-for="peer in livePeers"
                :key="peer.id"
                class="flex h-6 items-center gap-2 text-[0.6875rem] text-white"
              >
                <PersonAvatar :name="peer.name" :color="peer.color" />
                <span class="min-w-0 truncate">{{ peer.name }}</span>
              </li>
            </ul>
            <p class="mt-3 text-[0.6875rem] leading-4 text-white/60">
              {{ unavailable ? t.noTransport : t.anyone }}
            </p>
          </div>
          <div class="flex items-center gap-2 border-t border-white/10 px-4 py-3">
            <button
              type="button"
              class="flex h-6 items-center gap-1.5 rounded-[0.3125rem] border border-white/15 px-2 text-[0.6875rem] font-[550] text-white hover:bg-white/5"
              @click="copyLink"
            >
              <icon-lucide-link class="size-3.5" />
              {{ t.copyLink }}
            </button>
            <button
              v-if="liveRoom"
              type="button"
              class="ms-auto h-6 rounded-[0.3125rem] px-2 text-[0.6875rem] text-white/70 hover:bg-white/5 hover:text-white"
              @click="stopLive"
            >
              {{ t.stop }}
            </button>
          </div>
        </PopoverContent>
      </PopoverPortal>
    </AppPopoverRoot>
    <CloudDocumentShareDialog
      v-if="CLOUD_INCLUDED"
      v-model:open="cloudCanvasShareOpen"
      :document="cloudCanvas?.ref ?? null"
      :name="cloudCanvas?.name ?? ''"
      :address="cloudCanvasLink"
    />
    <CloudSaveToTeamDialog
      v-if="CLOUD_INCLUDED"
      v-model:open="cloudCanvasSaveOpen"
      :name="project?.manifest.title ?? ''"
      :busy="saving"
      :error="saveError"
      @save="saveToTeam"
    />
  </div>
</template>
