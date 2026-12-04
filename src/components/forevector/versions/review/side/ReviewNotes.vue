<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, shallowRef, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import type { ConflictChoice, Piece } from '@/app/forevector/versions/engine/types'
import { openBranchesOf } from '@/app/forevector/versions/model'
import {
  clashNotes,
  rippleNotes,
  type ClashNote,
  type OtherBranch,
  type RippleNote
} from '@/app/forevector/versions/notes'
import { otherBranchesOf } from '@/app/forevector/versions/notes/source'
import { resolutionOf, withResolution } from '@/app/forevector/versions/review/notes'
import { openReview } from '@/app/forevector/versions/review/open'
import { useReviewNames } from '@/app/forevector/versions/review/people'
import { useReviewSession } from '@/app/forevector/versions/review/session'
import AppButton from '@/components/ui/button/AppButton.vue'
import sideTheme from '@/theme/forevector/versions/review/side'

/**
 * Forevector: the Notes over the conversation, each only when true (plans: `diff.md`, Simplified
 * for design): "Also changes 12 other screens via Color/Surface", which opens Also affected;
 * "Bea is changing Hero / CTA on another branch", which opens hers; and the conflicts with main,
 * each resolved here as Keep main or Keep this.
 */
const t = useMessages('work/versions')
const ui = tv(sideTheme)()
const session = useReviewSession()
const nameOf = useReviewNames(session, () => t.value.reviewYou)

const changes = computed(() => session.whole.value.value?.changes ?? null)
const open = computed(() => session.branch.value?.state === 'open')
const ripples = computed(() => (changes.value ? rippleNotes(changes.value) : []))

/** The file's other open branches and their latest rounds: what a clash can change with. */
const siblingsKey = computed(() => {
  const branch = session.branch.value
  if (!branch || branch.state !== 'open') return ''
  return openBranchesOf(session.work.snapshot.value, branch.fileKey)
    .filter((other) => other.id !== branch.id)
    .map((other) => `${other.id}:${other.rounds.at(-1)?.head.key ?? ''}:${other.author.kind}`)
    .join('|')
})
const others = shallowRef<readonly OtherBranch[]>([])
watch(
  siblingsKey,
  async (key) => {
    const branchId = session.branch.value?.id
    if (!key || !branchId) {
      others.value = []
      return
    }
    const read = await otherBranchesOf(branchId).catch(() => [])
    if (siblingsKey.value === key) others.value = read
  },
  { immediate: true }
)
const clashes = computed(() =>
  open.value && changes.value ? clashNotes(changes.value, others.value) : []
)

const conflicts = computed(() => session.conflicts.value)
const shown = computed(
  () =>
    ripples.value.length > 0 ||
    clashes.value.length > 0 ||
    (open.value && conflicts.value.length > 0)
)

function rippleText(note: RippleNote): string {
  const count = t.value.reviewRippleCount(note.frameIds.length)
  return `${count} ${t.value.reviewVia({ names: note.causeName })}`
}

function clashText(note: ClashNote): string {
  const piece = note.layers[0]?.name ?? ''
  const branch = note.branchName
  if (!note.byAgent && note.by === session.viewer.value) {
    return t.value.reviewClashNoteMine({ piece, branch })
  }
  const name = note.byAgent ? note.by : nameOf(note.by)
  return t.value.reviewClashNote({ name, piece, branch })
}

function choice(piece: Piece): ConflictChoice | null {
  return resolutionOf(session.resolutions.value, piece.id)
}

function choose(piece: Piece, side: ConflictChoice): void {
  session.resolutions.value = withResolution(session.resolutions.value, piece.id, side)
}
</script>

<template>
  <div v-if="shown" :class="ui.notes()" data-test-id="review-notes">
    <div v-for="note in ripples" :key="note.causeId" :class="ui.note()">
      <div :class="ui.noteRow()">
        <icon-lucide-waves aria-hidden="true" />
        <button
          type="button"
          :class="[ui.noteText(), ui.noteLink()]"
          v-test-id="`review-note-ripple-${note.causeId}`"
          @click="session.affectedOpen.value = true"
        >
          {{ rippleText(note) }}
        </button>
      </div>
    </div>
    <div v-for="clash in clashes" :key="clash.branchId" :class="ui.note()">
      <div :class="ui.noteRow()">
        <icon-lucide-git-branch aria-hidden="true" />
        <button
          type="button"
          :class="[ui.noteText(), ui.noteLink()]"
          v-test-id="`review-note-clash-${clash.branchId}`"
          @click="openReview(clash.branchId)"
        >
          {{ clashText(clash) }}
        </button>
      </div>
    </div>
    <div v-if="open && conflicts.length" :class="ui.note()" data-test-id="review-note-conflicts">
      <div :class="ui.noteRow()">
        <icon-lucide-triangle-alert class="text-warning" aria-hidden="true" />
        <span :class="ui.noteText()">{{ t.reviewConflictsNote(conflicts.length) }}</span>
      </div>
      <ul :class="ui.conflicts()">
        <li v-for="piece in conflicts" :key="piece.id" :class="ui.conflict()">
          <span :class="ui.conflictName()">{{ piece.name }}</span>
          <AppButton
            v-for="side in ['main', 'branch'] as const"
            :key="side"
            variant="ghost"
            size="xs"
            :aria-pressed="choice(piece) === side"
            :class="choice(piece) === side ? 'bg-hover text-surface' : 'text-muted'"
            v-test-id="`review-keep-${side}-${piece.id}`"
            @click="choose(piece, side)"
          >
            {{ side === 'main' ? t.reviewKeepMain : t.reviewKeepThis }}
          </AppButton>
        </li>
      </ul>
    </div>
  </div>
</template>
