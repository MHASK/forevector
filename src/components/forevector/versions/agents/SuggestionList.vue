<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import type { EditorStore } from '@/app/editor/session'
import { dismissSuggestions } from '@/app/forevector/versions/agents/suggest/app'
import {
  acceptSuggestions,
  rejectSuggestions,
  type SuggestSession
} from '@/app/forevector/versions/agents/suggest/session'
import type { Piece } from '@/app/forevector/versions/engine/types'
import { toast } from '@/app/shell/ui'
import AppButton from '@/components/ui/button/AppButton.vue'
import { runLogTheme } from '@/theme/forevector/versions/agents'

/**
 * Forevector: a Suggest run's suggestions, by frame: each frame and each piece in it can be
 * accepted into the document (one undo step) or rejected; Accept all and Reject all take the rest.
 * Once none is left, the run's hidden copy goes.
 */
const { session } = defineProps<{ session: SuggestSession<EditorStore> }>()

const t = useMessages('work/agent')
const ui = tv(runLogTheme)()

const changes = computed(() => session.changes.value)
const frames = computed(() => {
  const set = changes.value
  if (!set) return []
  const byId = new Map(set.pieces.map((piece) => [piece.id, piece]))
  const listed = new Set<string>()
  const out = set.frames.map((frame) => {
    const pieces = frame.pieceIds.flatMap((id) => byId.get(id) ?? [])
    for (const piece of pieces) listed.add(piece.id)
    return { id: frame.id, name: frame.name, pieces }
  })
  // Variables, styles and pages belong to no frame.
  const loose = set.pieces.filter((piece) => !listed.has(piece.id))
  if (loose.length > 0) out.push({ id: '', name: '', pieces: loose })
  return out
})

/** What a suggestion does to its piece: added, removed, or its first changed property. */
function pieceWhat(piece: Piece): string {
  if (piece.status === 'added') return t.value.suggestAdded
  if (piece.status === 'deleted') return t.value.suggestRemoved
  return piece.properties[0]?.label ?? ''
}

function settle() {
  if (!session.active && (session.changes.value?.pieces.length ?? 0) === 0) {
    dismissSuggestions(session.taskId)
  }
}

function accept(pick: { pieces?: string[]; frames?: string[] }) {
  const result = acceptSuggestions(session, pick, t.value.acceptStep({ agent: session.agent }))
  if (!result.applied) toast.error(t.value.acceptRefused)
  settle()
}

function reject(pick: { pieces?: string[]; frames?: string[] }) {
  rejectSuggestions(session, pick)
  settle()
}

const all = computed(() => changes.value?.pieces.map((piece) => piece.id) ?? [])
</script>

<template>
  <div class="flex flex-col gap-1.5" data-test-id="suggestion-list">
    <div :class="ui.head()">
      <span :class="ui.title()">{{ t.suggestions }}</span>
      <span :class="ui.count()">{{ all.length }}</span>
      <template v-if="all.length">
        <AppButton size="xs" data-test-id="suggestions-reject-all" @click="reject({ pieces: all })">
          {{ t.rejectAll }}
        </AppButton>
        <AppButton
          variant="solid"
          color="primary"
          size="xs"
          data-test-id="suggestions-accept-all"
          @click="accept({ pieces: all })"
        >
          {{ t.acceptAll }}
        </AppButton>
      </template>
    </div>
    <p v-if="!all.length" :class="ui.muted()">{{ t.noSuggestions }}</p>
    <div v-else :class="ui.box()">
      <template v-for="frame in frames" :key="frame.id">
        <div v-if="frame.id" :class="ui.frameRow()">
          <span :class="ui.name()" class="font-medium">{{ frame.name }}</span>
          <span :class="ui.actions()">
            <AppButton variant="ghost" size="xs" @click="reject({ frames: [frame.id] })">
              {{ t.rejectSuggestion }}
            </AppButton>
            <AppButton
              variant="ghost"
              size="xs"
              v-test-id="`suggestion-frame-accept-${frame.id}`"
              @click="accept({ frames: [frame.id] })"
            >
              {{ t.acceptSuggestion }}
            </AppButton>
          </span>
        </div>
        <div v-for="piece in frame.pieces" :key="piece.id" :class="ui.row()">
          <span :class="ui.name()">{{ piece.name }}</span>
          <span :class="ui.what()">{{ pieceWhat(piece) }}</span>
          <span :class="ui.actions()">
            <AppButton variant="ghost" size="xs" @click="reject({ pieces: [piece.id] })">
              {{ t.rejectSuggestion }}
            </AppButton>
            <AppButton variant="ghost" size="xs" @click="accept({ pieces: [piece.id] })">
              {{ t.acceptSuggestion }}
            </AppButton>
          </span>
        </div>
      </template>
    </div>
  </div>
</template>
