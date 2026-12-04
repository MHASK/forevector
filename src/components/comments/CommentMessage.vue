<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, defineAsyncComponent, nextTick, ref, shallowRef, useTemplateRef } from 'vue'

import type { CommentImage } from '@open-pencil/scene-graph'
import type { Color } from '@open-pencil/scene-graph/primitives'
import { useMessages } from '@open-pencil/vue/i18n'

import { commentLineBreaksPlugin } from '@/app/comments/format'
import { COMMENT_MENTION, mentionPlugin } from '@/app/comments/mentions/plugin'
import { agentLogoNamed } from '@/app/forevector/ai/agent-logo'
import { useCommentMessages } from '@/app/forevector/comments/messages'
import AgentLogo from '@/components/forevector/ai/AgentLogo.vue'
import CommentImages from '@/components/forevector/comments/CommentImages.vue'
import CommentTime from '@/components/forevector/comments/CommentTime.vue'
import ReviewAuthor from '@/components/forevector/reviews/editor/ReviewAuthor.vue'
import MarkdownContent from '@/components/markdown/MarkdownContent.vue'
import PersonAvatar from '@/components/presence/PersonAvatar.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import messageTheme from '@/theme/forevector/comments/message'

import { useCommentAuthor } from './author'
import CommentMention from './CommentMention.vue'
import CommentMessageEdit from './CommentMessageEdit.vue'
import CommentReactions from './CommentReactions.vue'
import { comments } from './ui'

// Forevector: the emoji picker and its emoji load with the first reaction someone adds.
const EmojiPicker = defineAsyncComponent(() => import('./EmojiPicker.vue'))

/**
 * One message of a thread: who wrote it, when, and what. Forevector: given its thread (and, for a
 * reply, its own id), it is laid out as Paper's (theme/forevector/comments/message.ts) and offers
 * what may be done with it (`forevector/comments/messages.ts`): its reactions, Add reaction and
 * Message actions under the pointer, the menu's Edit and Delete, and editing in place. Without
 * them, as in a hover preview, it only reads, with the `actions` slot as before.
 */
const { author, color, at, text, images, agent, threadId, messageId } = defineProps<{
  author: string
  color?: Color
  at: string
  text: string
  images?: readonly CommentImage[]
  agent?: string
  /** Forevector: the thread the message is in, for its reactions, menu and editing. */
  threadId?: string
  /** Forevector: the reply it is; without one, the thread's first comment. */
  messageId?: string
}>()

defineSlots<{ actions?(): unknown }>()

const who = useCommentAuthor()
const ui = comments()
// Forevector: the message in Paper's measures, and its menu with Paper's 12 a side.
const look = tv(messageTheme)()
const menu = useMenuUI({ content: look.menuContent(), item: look.menuItem() })
const words = useMessages('comments/message')
// Mentions render as names in the accent; other links stay links.
const components = { [COMMENT_MENTION]: CommentMention }
// Forevector: a single line break shows as one, as Shift+Enter wrote it.
const plugins = [mentionPlugin(), commentLineBreaksPlugin()]

// Forevector: what this person may do with the message, while its thread is in the document.
const actions = useCommentMessages()
const id = computed(() => messageId ?? threadId ?? '')
const live = computed(() => !!threadId && actions.isLive(threadId, id.value))
const reactions = computed(() =>
  threadId && live.value ? actions.reactions(threadId, id.value) : []
)
const canReact = computed(() => !!threadId && actions.canReact(threadId, id.value))
const canEdit = computed(() => !!threadId && actions.canEdit(threadId, id.value))
const canDelete = computed(() => !!threadId && actions.canDelete(threadId, id.value))
const hasMenu = computed(() => canEdit.value || canDelete.value)
const editing = ref(false)
const menuOpen = ref(false)
const moreButton = useTemplateRef<{ focus: () => void }>('moreButton')
// Forevector: the button the emoji picker opened from, and so where it shows; null when closed.
const pickerFrom = shallowRef<HTMLElement | null>(null)
const pickerOpen = computed({
  get: () => pickerFrom.value !== null,
  set: (open: boolean) => {
    if (!open) pickerFrom.value = null
  }
})
// Forevector: the picker opens under the button, aligned to the card's start, as Paper's does.
const pickerReference = computed(() => {
  const anchor = pickerFrom.value
  if (!anchor) return null
  return {
    contextElement: anchor,
    getBoundingClientRect() {
      const button = anchor.getBoundingClientRect()
      const card =
        anchor.closest('[role="dialog"]') ?? anchor.closest('[data-slot="comment-message"]')
      const start = card?.getBoundingClientRect().left ?? button.left
      return new DOMRect(start, button.top, Math.max(button.right - start, 1), button.height)
    }
  }
})

function openPicker(anchor: HTMLElement) {
  pickerFrom.value = anchor
}

function openPickerFrom(event: MouseEvent) {
  if (event.currentTarget instanceof HTMLElement) openPicker(event.currentTarget)
}

function react(emoji: string) {
  if (threadId) actions.react(threadId, id.value, emoji)
}

function startEditing() {
  editing.value = true
}

function stopEditing() {
  editing.value = false
  void nextTick(() => moreButton.value?.focus())
}

function save(next: string) {
  if (threadId) actions.edit(threadId, id.value, next)
  stopEditing()
}

function remove() {
  if (threadId) actions.remove(threadId, id.value)
}

// Forevector: choosing Edit puts the focus in the field, not back on the menu's button.
function onMenuClosed(event: Event) {
  if (editing.value) event.preventDefault()
}
</script>

<template>
  <article
    data-slot="comment-message"
    :data-message-id="live ? id : undefined"
    :data-editing="editing || undefined"
    :class="look.message()"
  >
    <!-- Forevector: an agent's message shows its AI system's logo on its face (reviews). -->
    <PersonAvatar :name="who.name(author)" :color="who.color(color)">
      <AgentLogo v-if="agent" :logo="agentLogoNamed(agent)" class="size-3" />
    </PersonAvatar>
    <!-- Forevector: the author edits their message in place: Cancel or Save, Enter saves. -->
    <CommentMessageEdit
      v-if="editing"
      :text="text"
      :can-be-empty="!!images?.length"
      @save="save"
      @cancel="stopEditing"
    />
    <div v-else :class="look.column()">
      <div :class="look.head()">
        <!-- Forevector: an agent's owner follows its name, quieter (reviews). -->
        <ReviewAuthor v-if="agent" :author="who.name(author)" :class="look.author()" />
        <span v-else :class="look.author()">{{ who.name(author) }}</span>
        <!-- Forevector: the time as the comments list writes it, the exact time in a tooltip. -->
        <CommentTime :at="at" :class="look.time()" />
        <!-- Forevector: a message that offers its own menu leaves the old slot out. -->
        <span v-if="!live && $slots.actions" :class="ui.messageActions()"
          ><slot name="actions"
        /></span>
      </div>
      <MarkdownContent
        v-if="text"
        :content="text"
        :components="components"
        :plugins="plugins"
        :class="look.text()"
      />
      <!-- Forevector: the pictures attached to the message. -->
      <CommentImages v-if="images?.length" :images="images" />
      <!-- Forevector: the emoji people reacted with, yours in blue, then one to add. -->
      <CommentReactions
        v-if="reactions.length > 0"
        :reactions="reactions"
        :me="actions.me.value"
        :interactive="canReact"
        :adding="pickerOpen"
        @toggle="react"
        @add="openPicker"
      />
    </div>
    <!-- Forevector: Add reaction and Message actions, shown under the pointer or keyboard focus. -->
    <div
      v-if="live && !editing && (canReact || hasMenu)"
      :class="look.actions()"
      :data-open="menuOpen || pickerOpen || undefined"
    >
      <IconButton
        v-if="canReact"
        :label="words.addReaction"
        :class="look.actionButton()"
        aria-haspopup="dialog"
        :aria-expanded="pickerOpen"
        data-test-id="comment-add-reaction"
        @click="openPickerFrom"
      >
        <icon-lucide-smile-plus />
      </IconButton>
      <AppDropdownMenuRoot v-if="hasMenu" v-model:open="menuOpen" :modal="false">
        <DropdownMenuTrigger as-child>
          <IconButton
            ref="moreButton"
            :label="words.messageActions"
            :class="look.actionButton()"
            data-test-id="comment-message-actions"
          >
            <icon-lucide-ellipsis />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent
            :class="menu.content"
            align="end"
            :side-offset="4"
            @close-auto-focus="onMenuClosed"
          >
            <DropdownMenuItem
              v-if="canEdit"
              :class="menu.item"
              data-command="comment-message-edit"
              @select="startEditing"
            >
              {{ words.edit }}
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="canDelete"
              :class="menu.item"
              data-command="comment-message-delete"
              @select="remove"
            >
              {{ words.delete }}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </AppDropdownMenuRoot>
    </div>
    <EmojiPicker
      v-if="pickerReference"
      v-model:open="pickerOpen"
      :reference="pickerReference"
      :anchor="pickerFrom"
      @pick="react"
    />
  </article>
</template>
