<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref } from 'vue'

import type { Rect } from '@open-pencil/scene-graph/primitives'
import { useMessages } from '@open-pencil/vue/i18n'

import type { Piece, PieceStatus } from '@/app/forevector/versions/engine/types'
import { changeLines } from '@/app/forevector/versions/review/changes'
import { useReviewSession } from '@/app/forevector/versions/review/session'
import { regionAnchor } from '@/app/forevector/versions/review/threads'
import AppButton from '@/components/ui/button/AppButton.vue'
import stageTheme from '@/theme/forevector/versions/review/stage'

import ThreadComposer from '../threads/ThreadComposer.vue'

/**
 * Forevector: a changed layer's popover (plans: `diff.md`, Simplified for design): its name and
 * what happened to it, its plain lines ("Fill  Neutral/900 → Sand/500"), and Comment, which pins a
 * comment to it on the screen.
 */
const { piece, rect } = defineProps<{ piece: Piece; rect: Rect | null }>()

const t = useMessages('work/versions')
const ui = tv(stageTheme)()
const session = useReviewSession()
const writing = ref(false)

const lines = computed(() => changeLines(piece))
const canComment = computed(() => session.branch.value?.state === 'open' && !!rect)
const anchor = computed(() =>
  rect ? regionAnchor(piece, piece.frameId ?? session.selected.value ?? piece.id, rect) : null
)

const statusWords = computed<Record<PieceStatus, string>>(() => ({
  added: t.value.reviewStatusAdded,
  modified: t.value.reviewStatusModified,
  deleted: t.value.reviewStatusDeleted,
  renamed: t.value.reviewStatusRenamed,
  moved: t.value.reviewStatusMoved
}))

function created(id: string): void {
  writing.value = false
  session.focusedPiece.value = null
  session.activeThread.value = id
}
</script>

<template>
  <div :class="ui.popHead()">
    <strong :class="ui.popName()">{{ piece.name }}</strong>
    <span :class="ui.popStatus()">{{ statusWords[piece.status] }}</span>
  </div>
  <ul v-if="lines.length" :class="ui.popLines()">
    <li v-for="line in lines" :key="line.key" class="contents">
      <span :class="ui.popLabel()">{{ line.label }}</span>
      <span :class="ui.popValue()">
        <template v-if="line.before !== null && line.after !== null">
          {{ line.before }}<span :class="ui.popArrow()" aria-hidden="true">→</span>{{ line.after }}
        </template>
        <span v-else-if="line.before !== null" :class="ui.popGone()">{{ line.before }}</span>
        <template v-else>{{ line.after ?? '' }}</template>
      </span>
    </li>
  </ul>
  <ThreadComposer
    v-if="writing && anchor"
    class="-mx-3 -mb-3 mt-3 border-t border-border"
    :anchor="anchor"
    :target="piece.name"
    @cancel="writing = false"
    @created="created"
  />
  <div v-else-if="canComment" :class="ui.popActions()">
    <AppButton
      variant="outline"
      size="xs"
      data-test-id="review-layer-comment"
      @click="writing = true"
    >
      <template #leading><icon-lucide-message-square /></template>
      {{ t.reviewComment }}
    </AppButton>
  </div>
</template>
