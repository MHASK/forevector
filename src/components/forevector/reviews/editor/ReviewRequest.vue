<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref, useId, useTemplateRef } from 'vue'

import type { CommentReviewer } from '@open-pencil/scene-graph'
import { reviewTitleOf } from '@open-pencil/scene-graph/comments'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { requestReview } from '@/app/forevector/reviews/actions'
import { personReviewer, reviewCandidates, reviewerLabel } from '@/app/forevector/reviews/people'
import { candidateMatches, reviewerToAdd } from '@/app/forevector/reviews/view'
import theme from '@/theme/forevector/reviews/editor'

import { useReviewColors } from './faces'
import ReviewFace from './ReviewFace.vue'
import ReviewName from './ReviewName.vue'

const { frameIds } = defineProps<{ frameIds: readonly string[] }>()
const emit = defineEmits<{ done: [threadId: string] }>()

const store = useEditorStore()
const text = useMessages('reviews/editor')
const ui = tv(theme)()
const { faceColor } = useReviewColors(null)
const listId = useId()

const title = ref(reviewTitleOf(frameIds.flatMap((id) => store.graph.getNode(id) ?? [])))
const query = ref('')
const chosen = ref<CommentReviewer[]>([])
const note = ref('')
const listOpen = ref(false)
const highlighted = ref(0)
const reviewerInput = useTemplateRef<HTMLInputElement>('reviewerInput')

const candidates = computed(() => reviewCandidates(store))
const matches = computed(() => candidateMatches(candidates.value, chosen.value, query.value))
const listShown = computed(() => listOpen.value && matches.value.length > 0)
const optionId = (index: number) => `${listId}-${index}`

function add(reviewer: CommentReviewer | null | undefined) {
  if (!reviewer || chosen.value.some((each) => each.id === reviewer.id)) return
  chosen.value = [...chosen.value, reviewer]
  query.value = ''
  highlighted.value = 0
}

function addTyped() {
  add(reviewerToAdd(candidates.value, chosen.value, query.value, personReviewer))
}

function remove(reviewer: CommentReviewer) {
  chosen.value = chosen.value.filter((each) => each.id !== reviewer.id)
  reviewerInput.value?.focus()
}

function move(step: number) {
  if (!listOpen.value) {
    listOpen.value = true
    return
  }
  const count = matches.value.length
  if (count > 0) highlighted.value = (highlighted.value + step + count) % count
}

function onReviewerKey(event: KeyboardEvent) {
  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      move(1)
      break
    case 'ArrowUp':
      event.preventDefault()
      move(-1)
      break
    case 'Enter':
      event.preventDefault()
      event.stopPropagation()
      if (listShown.value) add(matches.value[highlighted.value])
      else addTyped()
      break
    case 'Escape':
      if (!listShown.value) break
      event.preventDefault()
      event.stopPropagation()
      listOpen.value = false
      break
    default:
      break
  }
}

function onReviewerInput() {
  listOpen.value = true
  highlighted.value = 0
}

function submit() {
  if (chosen.value.length === 0) return
  const id = requestReview(store, {
    frameIds,
    title: title.value,
    note: note.value,
    reviewers: chosen.value
  })
  if (id) emit('done', id)
}

defineExpose({ focus: () => reviewerInput.value?.focus() })
</script>

<template>
  <form :class="ui.request()" @submit.prevent="submit">
    <!-- Forevector: who should review the frames: a title, the people and agents asked, and a
         note, as the first comment of the review's thread. -->
    <label :class="ui.field()">
      <span :class="ui.fieldIcon()"><icon-lucide-frame aria-hidden="true" /></span>
      <input
        v-model="title"
        :aria-label="text.reviewTitle"
        :class="ui.fieldInput()"
        autocomplete="off"
        spellcheck="false"
        data-test-id="review-request-title"
      />
    </label>
    <div :class="ui.addRow()">
      <label :class="ui.addField()">
        <span :class="ui.fieldIcon()"><icon-lucide-user-plus aria-hidden="true" /></span>
        <input
          ref="reviewerInput"
          v-model="query"
          role="combobox"
          aria-autocomplete="list"
          :aria-label="text.addReviewer"
          :aria-expanded="listShown"
          :aria-controls="listShown ? listId : undefined"
          :aria-activedescendant="listShown ? optionId(highlighted) : undefined"
          :placeholder="text.addPeopleOrAgents"
          :class="ui.fieldInput()"
          autocomplete="off"
          spellcheck="false"
          data-test-id="review-request-reviewer-input"
          @focus="listOpen = true"
          @blur="listOpen = false"
          @input="onReviewerInput"
          @keydown="onReviewerKey"
        />
      </label>
      <button
        type="button"
        :class="ui.addButton()"
        data-test-id="review-request-add"
        @click="addTyped"
      >
        {{ text.add }}
      </button>
      <ul v-if="listShown" :id="listId" role="listbox" :class="ui.suggestions()">
        <li
          v-for="(candidate, index) in matches"
          :id="optionId(index)"
          :key="candidate.id"
          role="option"
          :aria-selected="index === highlighted"
          :data-highlighted="index === highlighted || undefined"
          :class="ui.suggestion()"
          data-test-id="review-request-candidate"
          :data-reviewer-id="candidate.id"
          @mousedown.prevent
          @pointermove="highlighted = index"
          @click="add(candidate)"
        >
          <ReviewFace :reviewer="candidate" :color="faceColor(candidate)" />
          <ReviewName :reviewer="candidate" />
        </li>
      </ul>
    </div>
    <ul :aria-label="text.reviewers" :class="ui.chosen()">
      <li
        v-for="reviewer in chosen"
        :key="reviewer.id"
        :class="ui.chosenRow()"
        data-test-id="review-request-reviewer"
        :data-reviewer-id="reviewer.id"
      >
        <ReviewFace :reviewer="reviewer" :color="faceColor(reviewer)" />
        <ReviewName :reviewer="reviewer" />
        <button
          type="button"
          :class="ui.remove()"
          :aria-label="text.removeReviewer({ name: reviewerLabel(reviewer) })"
          data-test-id="review-request-remove"
          @click="remove(reviewer)"
        >
          <icon-lucide-x aria-hidden="true" />
        </button>
      </li>
    </ul>
    <textarea
      v-model="note"
      rows="3"
      :aria-label="text.note"
      :placeholder="text.notePlaceholder"
      :class="ui.note()"
      data-test-id="review-request-note"
      @keydown.meta.enter.prevent="submit"
      @keydown.ctrl.enter.prevent="submit"
    />
    <button
      type="submit"
      :class="ui.submit()"
      :disabled="chosen.length === 0"
      data-test-id="review-request-submit"
    >
      {{ text.request }}
    </button>
  </form>
</template>
