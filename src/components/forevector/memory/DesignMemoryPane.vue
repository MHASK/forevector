<script setup lang="ts">
/**
 * Forevector: Memory, a page of Brand in the Design editor's left pane: the file's design memory
 * (`src/app/forevector/memory`). Rules people and agents follow here, with who added each and
 * when; frames pinned as the file's look; and the rules agents suggest, which wait for a person
 * to accept or dismiss them. Agents read it through get_design_memory, and the app's own agent
 * reads it with every message. A viewer sees it without the buttons.
 */
import { computed, shallowRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { personAuthor } from '@/app/forevector/memory/author'
import {
  acceptSuggestion,
  addRule,
  designMemoryOf,
  dismissSuggestion,
  editRule,
  pinReferences,
  removeRule,
  setReferenceNote,
  unpinReference
} from '@/app/forevector/memory/document'
import {
  MEMORY_LIMITS,
  sameRuleText,
  type MemoryReference,
  type MemoryRule,
  type MemorySuggestion
} from '@/app/forevector/memory/model'
import { useDesignMemory } from '@/app/forevector/memory/use'
import { useDateFormat } from '@/app/i18n/date'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import { memory as ui } from '@/theme/forevector/memory'

import MemoryReferenceThumbnail from './MemoryReferenceThumbnail.vue'
import MemoryTextField from './MemoryTextField.vue'

const t = useMessages('panels/memory')
const dates = useDateFormat()
const { memory, editable, store, editor: activeEditor, openSuggestions } = useDesignMemory()

/** What the person is writing: a new rule, a rule rewritten, or a reference note. */
type Editing = { kind: 'new-rule' } | { kind: 'rule'; id: string } | { kind: 'note'; id: string }
const editing = shallowRef<Editing | null>(null)
/** Why the last change was not made, shown under its group until the next one. */
const notice = shallowRef<{ group: 'rules' | 'references'; text: string } | null>(null)

const isEditing = (kind: Editing['kind'], id?: string) => {
  const current = editing.value
  return current?.kind === kind && (!id || ('id' in current && current.id === id))
}

function startEditing(next: Editing) {
  if (!editable.value) return
  notice.value = null
  editing.value = next
}

const stopEditing = () => (editing.value = null)

const by = () => {
  const editor = store()
  return editor ? personAuthor(editor) : null
}

// Rules

function addRuleText(text: string) {
  stopEditing()
  const editor = store()
  const author = by()
  if (!editor || !author) return
  const current = designMemoryOf(editor)
  if (current.rules.some((rule) => sameRuleText(rule.text, text))) {
    notice.value = { group: 'rules', text: t.value.ruleExists }
  } else if (current.rules.length >= MEMORY_LIMITS.rules) {
    notice.value = { group: 'rules', text: t.value.rulesFull({ count: MEMORY_LIMITS.rules }) }
  } else {
    addRule(editor, text, author)
  }
}

function saveRule(rule: MemoryRule, text: string) {
  stopEditing()
  const editor = store()
  const author = by()
  if (editor && author) editRule(editor, rule.id, text, author)
}

function deleteRule(rule: MemoryRule) {
  notice.value = null
  const editor = store()
  if (editor) removeRule(editor, rule.id)
}

function ruleMeta(rule: MemoryRule): string {
  const parts = rule.editedBy
    ? [t.value.editedBy({ name: rule.editedBy.name, time: dates.relative(rule.editedAt) })]
    : [rule.addedBy.name, dates.relative(rule.addedAt)]
  if (rule.origin) parts.push(t.value.acceptedFrom({ name: rule.origin.suggestedBy.name }))
  return parts.join(' · ')
}

// Suggestions

function accept(suggestion: MemorySuggestion) {
  notice.value = null
  const editor = store()
  const author = by()
  if (editor && author) acceptSuggestion(editor, suggestion.id, author)
}

function dismiss(suggestion: MemorySuggestion) {
  notice.value = null
  const editor = store()
  const author = by()
  if (editor && author) dismissSuggestion(editor, suggestion.id, author)
}

function suggestionMeta(suggestion: MemorySuggestion): string {
  const name = suggestion.suggestedBy.name
  const time = dates.relative(suggestion.suggestedAt)
  return suggestion.source === 'review'
    ? t.value.suggestedAfterReview({ name, time })
    : `${name} · ${time}`
}

// References

const selectedIds = computed(() => [...(activeEditor.value?.state.selectedIds ?? [])])
const canPin = computed(() => editable.value && selectedIds.value.length > 0)

function pinSelection() {
  const editor = store()
  const author = by()
  if (!editor || !author) return
  notice.value = null
  const room = MEMORY_LIMITS.references - memory.value.references.length
  const made = pinReferences(editor, selectedIds.value, author)
  if (made.length > 0) return
  const full = room <= 0
  notice.value = {
    group: 'references',
    text: full ? t.value.referencesFull({ count: MEMORY_LIMITS.references }) : t.value.nothingToPin
  }
}

/** The layer a reference pins, when its page is loaded and it is still there. */
const layerOf = (reference: MemoryReference) => store()?.graph.getNode(reference.nodeId)
const pageName = (reference: MemoryReference) => store()?.graph.getNode(reference.pageId)?.name
const isGone = (reference: MemoryReference) => pageName(reference) === undefined

function referenceMeta(reference: MemoryReference): string {
  const page = pageName(reference)
  if (page === undefined) return t.value.referenceGone
  return [page, reference.addedBy.name].join(' · ')
}

/** Shows a reference: its page, with the frame selected and in view. */
async function reveal(reference: MemoryReference) {
  const editor = store()
  if (!editor || isGone(reference)) return
  if (editor.state.currentPageId !== reference.pageId) await editor.switchPage(reference.pageId)
  if (store() !== editor || !editor.graph.getNode(reference.nodeId)) return
  editor.select([reference.nodeId])
  editor.zoomToSelection()
}

function saveNote(reference: MemoryReference, text: string) {
  stopEditing()
  const editor = store()
  if (editor) setReferenceNote(editor, reference.id, text)
}

function unpin(reference: MemoryReference) {
  notice.value = null
  const editor = store()
  if (editor) unpinReference(editor, reference.id)
}
</script>

<template>
  <div :class="ui.body" data-test-id="fv-memory-pane">
    <p :class="ui.intro">{{ t.description }}</p>
    <p v-if="!editable" :class="ui.notice" role="note">{{ t.readOnly }}</p>

    <section
      v-if="openSuggestions.length > 0"
      :class="ui.section"
      :aria-label="t.suggestions"
      data-test-id="fv-memory-suggestions"
    >
      <div :class="ui.head">
        <h3 :class="ui.title">{{ t.suggestions }}</h3>
      </div>
      <div
        v-for="suggestion in openSuggestions"
        :key="suggestion.id"
        :class="ui.row"
        v-test-id="`fv-memory-suggestion-${suggestion.id}`"
      >
        <div :class="ui.rowBody">
          <span :class="ui.rowText">{{ suggestion.text }}</span>
          <span v-if="suggestion.reason" :class="ui.rowReason">{{ suggestion.reason }}</span>
          <span :class="ui.rowMeta">{{ suggestionMeta(suggestion) }}</span>
          <div v-if="editable" :class="ui.decide">
            <AppButton
              size="xs"
              color="primary"
              variant="solid"
              data-test-id="fv-memory-accept"
              @click="accept(suggestion)"
            >
              {{ t.accept }}
            </AppButton>
            <AppButton size="xs" data-test-id="fv-memory-dismiss" @click="dismiss(suggestion)">
              {{ t.dismiss }}
            </AppButton>
          </div>
        </div>
      </div>
    </section>

    <section :class="ui.section" :aria-label="t.rules" data-test-id="fv-memory-rules">
      <div :class="ui.head">
        <h3 :class="ui.title">{{ t.rules }}</h3>
        <IconButton
          v-if="editable"
          :label="t.addRule"
          :class="ui.headAction"
          data-test-id="fv-memory-add-rule"
          @click="startEditing({ kind: 'new-rule' })"
        >
          <icon-lucide-plus :class="ui.headActionIcon" />
        </IconButton>
      </div>
      <MemoryTextField
        v-if="isEditing('new-rule')"
        :label="t.addRule"
        :placeholder="t.rulePlaceholder"
        @submit="addRuleText"
        @cancel="stopEditing"
      />
      <template v-for="rule in memory.rules" :key="rule.id">
        <MemoryTextField
          v-if="isEditing('rule', rule.id)"
          :initial="rule.text"
          :label="t.editRule"
          @submit="saveRule(rule, $event)"
          @cancel="stopEditing"
        />
        <div
          v-else
          :class="ui.row"
          v-test-id="`fv-memory-rule-${rule.id}`"
          @dblclick="startEditing({ kind: 'rule', id: rule.id })"
        >
          <div :class="ui.rowBody">
            <span :class="ui.rowText">{{ rule.text }}</span>
            <span :class="ui.rowMeta">{{ ruleMeta(rule) }}</span>
          </div>
          <div v-if="editable" :class="ui.rowActions">
            <IconButton
              :label="t.editRule"
              :class="ui.rowAction"
              @click="startEditing({ kind: 'rule', id: rule.id })"
            >
              <icon-lucide-pencil :class="ui.rowActionIcon" />
            </IconButton>
            <IconButton :label="t.deleteRule" :class="ui.rowAction" @click="deleteRule(rule)">
              <icon-lucide-trash-2 :class="ui.rowActionIcon" />
            </IconButton>
          </div>
        </div>
      </template>
      <p v-if="memory.rules.length === 0 && !isEditing('new-rule')" :class="ui.empty">
        {{ t.noRules }}
      </p>
      <p v-if="notice?.group === 'rules'" :class="ui.notice" role="status">{{ notice.text }}</p>
    </section>

    <section :class="ui.section" :aria-label="t.references" data-test-id="fv-memory-references">
      <div :class="ui.head">
        <h3 :class="ui.title">{{ t.references }}</h3>
        <IconButton
          v-if="editable"
          :label="t.pinSelectionHint"
          :disabled="!canPin"
          :class="ui.headAction"
          data-test-id="fv-memory-pin"
          @click="pinSelection"
        >
          <icon-lucide-pin :class="ui.headActionIcon" />
        </IconButton>
      </div>
      <template v-for="reference in memory.references" :key="reference.id">
        <div :class="ui.reference" v-test-id="`fv-memory-reference-${reference.id}`">
          <button
            type="button"
            :class="ui.referenceOpen"
            :disabled="isGone(reference)"
            @click="reveal(reference)"
          >
            <MemoryReferenceThumbnail
              :node-id="layerOf(reference) ? reference.nodeId : undefined"
              :alt="reference.name"
            />
            <span :class="ui.rowBody">
              <span :class="ui.referenceName">{{ reference.name }}</span>
              <span :class="ui.referenceMeta">{{ referenceMeta(reference) }}</span>
              <span v-if="reference.note && !isEditing('note', reference.id)" :class="ui.rowReason">
                {{ reference.note }}
              </span>
            </span>
          </button>
          <div v-if="editable" :class="ui.referenceActions">
            <IconButton
              :label="t.editNote"
              :class="ui.rowAction"
              @click="startEditing({ kind: 'note', id: reference.id })"
            >
              <icon-lucide-pencil :class="ui.rowActionIcon" />
            </IconButton>
            <IconButton :label="t.unpin" :class="ui.rowAction" @click="unpin(reference)">
              <icon-lucide-pin-off :class="ui.rowActionIcon" />
            </IconButton>
          </div>
        </div>
        <MemoryTextField
          v-if="isEditing('note', reference.id)"
          :initial="reference.note ?? ''"
          clearable
          :label="t.editNote"
          :placeholder="t.notePlaceholder"
          @submit="saveNote(reference, $event)"
          @cancel="stopEditing"
        />
      </template>
      <p v-if="memory.references.length === 0" :class="ui.empty">{{ t.noReferences }}</p>
      <p v-if="notice?.group === 'references'" :class="ui.notice" role="status">
        {{ notice.text }}
      </p>
    </section>
  </div>
</template>
