<script setup lang="ts">
import {
  ContextMenuItem,
  ContextMenuSeparator,
  DropdownMenuItem,
  DropdownMenuSeparator
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { CommentThread } from '@open-pencil/scene-graph'
import { reviewState } from '@open-pencil/scene-graph/comments'
import { useMessages } from '@open-pencil/vue/i18n'

import { useComments } from '@/app/comments/use'
import { useEditorStore } from '@/app/editor/active-store'
import { useCommentFix } from '@/app/forevector/comments/use-fix'
import { copyCommentLink } from '@/app/forevector/editing/link'
import { askAgain, isMine } from '@/app/forevector/reviews/actions'
import { appMenuShortcutLabel } from '@/app/shell/menu/shortcut'
import AppShortcutText from '@/components/ui/menu/AppShortcutText.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import panelTheme from '@/theme/forevector/comments/panel'

/**
 * One list of comment actions for both the right-click menu and the "More actions" button.
 * Forevector: the "More actions" button of a row and of a card shows Paper's thread menu, Mark as
 * unread, Copy link and Delete comment, in plain rows; a review adds Ask again and Close review
 * for the person who asked (spec §5). Right-clicking a pin or a row also offers Resolve, which
 * no button stands beside there.
 */
const {
  thread,
  kind,
  showHide = false
} = defineProps<{
  thread: CommentThread
  kind: 'context' | 'dropdown'
  /** Offer Hide comments, as a pin's menu does in Figma. */
  showHide?: boolean
}>()

const store = useEditorStore()
const comments = useComments()
const commentFix = useCommentFix()
const messages = useMessages('comments')
const text = useMessages('comments/panel')
const ui = tv(panelTheme)()
const menuCls = useMenuUI({ item: ['justify-start gap-2', ui.threadItem()].join(' ') })
const itemCls = menuCls.item

const Item = computed(() => (kind === 'context' ? ContextMenuItem : DropdownMenuItem))
const Separator = computed(() =>
  kind === 'context' ? ContextMenuSeparator : DropdownMenuSeparator
)

// Forevector: a review is closed or reopened only by the person who asked for it.
const asker = computed(() => !!thread.review && isMine(store, thread.review.requester))
const canResolve = computed(() => comments.canComment.value && (!thread.review || asker.value))
const canAskAgain = computed(() => {
  if (!asker.value || !comments.canComment.value) return false
  const state = reviewState(thread)
  return (
    state?.phase === 'reopened' ||
    !!state?.reviewers.some((reviewer) => reviewer.status === 'changes')
  )
})
const canDelete = computed(() => comments.canComment.value && comments.canDelete(thread.id))

function copyLink() {
  void copyCommentLink(store, thread)
}

function askReviewAgain() {
  askAgain(store, thread.id)
}

function closeReview() {
  comments.setResolved(thread.id, true)
}
</script>

<template>
  <component
    :is="Item"
    v-if="kind === 'context' && canResolve && (!thread.review || thread.resolved)"
    :class="itemCls"
    data-command="comment-resolve"
    @select="comments.setResolved(thread.id, !thread.resolved)"
  >
    {{ thread.resolved ? text.markUnresolved : text.markResolved }}
  </component>
  <!-- Forevector: hands the thread to this device's agent (`forevector/comments/fix.ts`). -->
  <component
    :is="Item"
    v-if="commentFix.canFix(thread)"
    :class="itemCls"
    data-command="comment-fix-with-agent"
    @select="commentFix.fix(thread.id)"
  >
    {{ messages.fixWithAgent }}
  </component>
  <component
    :is="Item"
    :class="itemCls"
    data-command="comment-mark-unread"
    @select="comments.markUnread(thread.id)"
  >
    {{ text.markUnread }}
  </component>
  <component :is="Item" :class="itemCls" data-command="comment-copy-link" @select="copyLink">
    {{ text.copyLink }}
  </component>
  <component
    :is="Item"
    v-if="canAskAgain"
    :class="itemCls"
    data-command="comment-ask-again"
    @select="askReviewAgain"
  >
    {{ text.askAgain }}
  </component>
  <component
    :is="Item"
    v-if="asker && canResolve && !thread.resolved"
    :class="itemCls"
    data-command="comment-close-review"
    @select="closeReview"
  >
    {{ text.closeReview }}
  </component>
  <component
    :is="Item"
    v-if="canDelete"
    :class="itemCls"
    data-command="comment-delete"
    @select="comments.requestDelete(thread.id)"
  >
    {{ text.deleteComment }}
  </component>
  <template v-if="showHide">
    <component :is="Separator" :class="menuCls.separator" />
    <component
      :is="Item"
      :class="itemCls"
      data-command="comments-hide"
      @select="comments.toggleOnCanvas"
    >
      <span class="flex-1">{{ messages.hideComments }}</span>
      <AppShortcutText>{{ appMenuShortcutLabel('view-comments') }}</AppShortcutText>
    </component>
  </template>
</template>
