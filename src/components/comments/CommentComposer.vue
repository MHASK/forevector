<script setup lang="ts">
import { useTextareaAutosize } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, inject, nextTick, onBeforeUnmount, useTemplateRef } from 'vue'

import { MAX_COMMENT_IMAGES } from '@open-pencil/scene-graph/comments'
import { useMessages } from '@open-pencil/vue/i18n'

import {
  commentFormatForKey,
  continueList,
  formatComment,
  type CommentEdit
} from '@/app/comments/format'
import { commentCardKey, holdUnsent } from '@/app/forevector/comments/discard'
import { releaseCommentImageDrafts, type CommentImageDraft } from '@/app/forevector/comments/images'
import { useCommentWriter } from '@/app/forevector/comments/writer'
import CommentFace from '@/components/forevector/comments/CommentFace.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import canvasTheme from '@/theme/forevector/comments/canvas'

import { useCommentImages } from './useCommentImages'

/**
 * Where a comment or reply is written. Enter sends and Shift+Enter starts a new line or list
 * item, which the sent text keeps; Figma's shortcuts format the selection as Markdown
 * (`format.ts`). Escape asks the card to close, which first asks before unsent text is lost.
 */
// Forevector: the measured reference's composer (plans/figma-comments-spec.md §1.5, §2.1): your
// face beside a plain field on the control fill, Send under it, Attach image before Send, and no
// `@` menu. While it holds text, closing the card asks "Discard changes?" (forevector/comments).
const { label, attachable = false } = defineProps<{
  label: string
  attachable?: boolean
}>()

const emit = defineEmits<{ submit: [text: string, images: CommentImageDraft[]]; cancel: [] }>()

const text = defineModel<string>({ default: '' })
const input = useTemplateRef<HTMLTextAreaElement>('input')
useTextareaAutosize({ element: input, input: text })

const messages = useMessages('comments')
const ui = tv(canvasTheme)()
const writer = useCommentWriter()
const pictures = useCommentImages()
const held = pictures.images
const empty = computed(() => text.value.trim() === '' && held.value.length === 0)
const busy = computed(() => pictures.preparing.value > 0)

if (inject(commentCardKey, false)) onBeforeUnmount(holdUnsent(() => !empty.value))

function submit() {
  if (empty.value || busy.value) return
  const sent = pictures.take()
  emit('submit', text.value.trim(), sent)
  releaseCommentImageDrafts(sent)
}

function attachFrom(event: ClipboardEvent | DragEvent, data: DataTransfer | null) {
  const files = attachable ? pictures.filesOf(data) : []
  if (files.length === 0) return
  event.preventDefault()
  event.stopPropagation()
  void pictures.add(files)
}

function allowDrop(event: DragEvent) {
  if (!attachable || !event.dataTransfer?.types.includes('Files')) return
  event.preventDefault()
  event.stopPropagation()
}

function apply(next: CommentEdit) {
  text.value = next.value
  void nextTick(() => input.value?.setSelectionRange(next.start, next.end))
}

function onKeydown(event: KeyboardEvent) {
  const element = input.value
  // Enter also confirms a word in an input method; that is not sending.
  if (!element || event.isComposing) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    emit('cancel')
    return
  }
  const current = {
    value: text.value,
    start: element.selectionStart,
    end: element.selectionEnd
  }
  if (event.code === 'Enter' || event.code === 'NumpadEnter') {
    if (event.altKey || event.metaKey || event.ctrlKey) return
    if (!event.shiftKey) {
      event.preventDefault()
      submit()
      return
    }
    const next = continueList(current)
    if (!next) return
    event.preventDefault()
    apply(next)
    return
  }
  const format = commentFormatForKey(event)
  if (!format) return
  // The editor binds some of these keys too, such as Cmd+K for the command palette.
  event.preventDefault()
  event.stopPropagation()
  apply(formatComment(current, format))
}

function focus() {
  input.value?.focus()
}

defineExpose({ focus })
</script>

<template>
  <form
    data-slot="comment-composer"
    :class="ui.composer()"
    @submit.prevent="submit"
    @dragover="allowDrop"
    @drop="attachFrom($event, $event.dataTransfer)"
  >
    <CommentFace :name="writer.name" :color="writer.color" :class="ui.composerFace()" />
    <div :class="ui.composerColumn()">
      <!-- Forevector: with attachable, pictures picked, pasted or dropped go with the text. -->
      <div v-if="held.length > 0" :class="ui.images()">
        <div v-for="image in held" :key="image.id" :class="ui.image()">
          <img :src="image.previewURL" :alt="image.name" :class="ui.imagePicture()" />
          <button
            type="button"
            :aria-label="messages.removeImage({ name: image.name })"
            :class="ui.imageRemove()"
            @click="pictures.remove(image.id)"
          >
            <icon-lucide-x />
          </button>
        </div>
      </div>
      <textarea
        ref="input"
        v-model="text"
        rows="1"
        :aria-label="label"
        :placeholder="label"
        :class="ui.editor()"
        @keydown="onKeydown"
        @paste="attachFrom($event, $event.clipboardData)"
      />
      <div :class="ui.composerFoot()">
        <IconButton
          v-if="attachable"
          :label="messages.attachImage"
          :disabled="held.length >= MAX_COMMENT_IMAGES"
          :class="ui.attach()"
          data-test-id="comment-attach-image"
          @click="pictures.pick()"
        >
          <icon-lucide-image-plus class="size-3.5" />
        </IconButton>
        <button type="submit" :class="ui.send()" :disabled="busy" data-command="comment-send">
          {{ messages.send }}
        </button>
      </div>
    </div>
  </form>
</template>
