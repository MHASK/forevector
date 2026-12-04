<script setup lang="ts">
/**
 * Forevector: the player a prototype link opens on its own address (`/proto/<room>`), over the
 * whole window and with nothing of the editor around it. It keeps the frame on show in the
 * address, so a reload or a copied address plays from there.
 */
import { useRoute, useRouter } from 'vue-router'

import { linkPlayerRequest } from '@/app/forevector/prototype/viewer'

import PrototypePlayer from './PrototypePlayer.vue'

const route = useRoute()
const router = useRouter()

function showFrame(frameId: string) {
  const request = linkPlayerRequest.value
  if (!request || route.query.start === frameId) return
  void router.replace({ query: { ...route.query, page: request.pageId, start: frameId } })
}
</script>

<template>
  <Teleport to="body">
    <PrototypePlayer
      v-if="linkPlayerRequest"
      :key="linkPlayerRequest.startId"
      :request="linkPlayerRequest"
      standalone
      @frame="showFrame"
    />
  </Teleport>
</template>
