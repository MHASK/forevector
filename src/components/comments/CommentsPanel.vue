<script setup lang="ts">
import {
  ContextMenuContent,
  ContextMenuPortal,
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, useTemplateRef } from 'vue'

import type { CommentThread } from '@open-pencil/scene-graph'
import {
  COMMENT_SORTS,
  commentListAuthors,
  listCommentThreads,
  type CommentSort
} from '@open-pencil/scene-graph/comments'
import { useMessages } from '@open-pencil/vue/i18n'

import { useComments } from '@/app/comments/use'
import { useEditorStore } from '@/app/editor/active-store'
import { isMine } from '@/app/forevector/reviews/actions'
import ZoomDropdown from '@/components/editor/ZoomDropdown.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppContextMenuRoot from '@/components/ui/menu/AppContextMenuRoot.vue'
import AppContextMenuTrigger from '@/components/ui/menu/AppContextMenuTrigger.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import panelTheme from '@/theme/forevector/comments/panel'

import { useCommentAuthor } from './author'
import CommentActionsMenu from './CommentActionsMenu.vue'
import CommentListItem from './CommentListItem.vue'

/**
 * The comments list that takes over the right sidebar while the Comment tool is active.
 * Forevector: Paper's sidebar (spec §1.2) in Figma's place: "Comments" with our zoom, then the
 * Search field and the sort menu, then the author and page selects and the Show resolved toggle
 * in place of one Filter and sort menu, over a flat list of Paper's rows.
 */
const store = useEditorStore()
const comments = useComments()
const messages = useMessages('comments')
const text = useMessages('comments/panel')
const author = useCommentAuthor()
const ui = tv(panelTheme)()
const menuCls = useMenuUI({ content: 'min-w-32' })
const sortMenu = useMenuUI({ item: ['justify-start', ui.menuItem()].join(' ') })
const { listQuery, listShowResolved, listAuthor, listPage, listSort } = comments

/** Forevector: the selects' "Anyone" and "Any page", which no name or page id can be. */
const ANY = '\u0000any'

const searchField = useTemplateRef<HTMLInputElement>('searchField')

const pages = computed(() => {
  void store.state.sceneVersion
  return store.graph.getPages().map((page) => ({ id: page.id, name: page.name }))
})
const authors = computed(() => commentListAuthors(comments.threads.value))
// A person or page the filter kept that this document lacks reads as anyone or any page.
const shownAuthor = computed(() =>
  authors.value.includes(listAuthor.value) ? listAuthor.value : null
)
const shownPage = computed(() =>
  pages.value.some((page) => page.id === listPage.value) ? listPage.value : null
)

const authorValue = computed({
  get: () => shownAuthor.value ?? ANY,
  set: (value: string) => {
    listAuthor.value = value === ANY ? '' : value
  }
})
const pageValue = computed({
  get: () => shownPage.value ?? ANY,
  set: (value: string) => {
    listPage.value = value === ANY ? '' : value
  }
})
const authorOptions = computed(() => [
  { value: ANY, label: text.value.anyone },
  ...authors.value.map((name) => ({ value: name, label: author.name(name) }))
])
const pageOptions = computed(() => [
  { value: ANY, label: text.value.anyPage },
  ...pages.value.map((page) => ({ value: page.id, label: page.name }))
])
const sorts = computed<{ value: CommentSort; label: string }[]>(() => [
  { value: 'newest', label: text.value.newestFirst },
  { value: 'oldest', label: text.value.oldestFirst },
  { value: 'page', label: text.value.byPage }
])
const selectUI = computed(() => ({
  trigger: ui.select(),
  value: ui.selectValue(),
  chevron: ui.selectChevron()
}))

const listed = computed(() =>
  listCommentThreads(comments.threads.value, {
    query: listQuery.value,
    showResolved: listShowResolved.value,
    author: shownAuthor.value,
    pageId: shownPage.value,
    sort: listSort.value,
    pageOrder: pages.value.map((page) => page.id)
  })
)

const filtered = computed(
  () => listQuery.value.trim() !== '' || shownAuthor.value !== null || shownPage.value !== null
)

function setSort(value: unknown) {
  const sort = COMMENT_SORTS.find((entry) => entry === value)
  if (sort) listSort.value = sort
}

function toggleShowResolved() {
  listShowResolved.value = !listShowResolved.value
}

function clearSearch() {
  listQuery.value = ''
  searchField.value?.focus()
}

function blurSearch() {
  searchField.value?.blur()
}

/** A review is closed or reopened only by the person who asked for it. */
function canResolve(thread: CommentThread): boolean {
  if (!comments.canComment.value) return false
  return !thread.review || isMine(store, thread.review.requester)
}

function toggleResolved(thread: CommentThread) {
  comments.setResolved(thread.id, !thread.resolved)
}
</script>

<template>
  <section :class="ui.panel()" :aria-label="messages.comments" data-slot="comments-panel">
    <!-- Forevector: Paper's 32px header, no icon; the zoom stays where Figma puts it. -->
    <header :class="ui.header()">
      <span :class="ui.title()">{{ messages.comments }}</span>
      <ZoomDropdown />
    </header>

    <div :class="ui.controls()">
      <div :class="ui.controlRow()">
        <div :class="ui.search()">
          <span :class="ui.searchIcon()" aria-hidden="true">
            <icon-lucide-search :class="ui.searchGlyph()" />
          </span>
          <input
            ref="searchField"
            v-model="listQuery"
            type="search"
            :class="ui.searchField()"
            :placeholder="text.search"
            :aria-label="text.search"
            @keydown.esc.stop.prevent="blurSearch"
          />
          <button
            v-if="listQuery"
            type="button"
            :class="ui.searchClear()"
            :aria-label="text.clearSearch"
            data-command="comments-clear-search"
            @click="clearSearch"
          >
            <icon-lucide-x :class="ui.searchClearGlyph()" />
          </button>
        </div>
        <AppDropdownMenuRoot :modal="false">
          <DropdownMenuTrigger as-child>
            <IconButton :label="text.sort" :class="ui.controlButton()" data-command="comments-sort">
              <icon-lucide-chevrons-up-down :class="ui.sortGlyph()" />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent :class="menuCls.content" align="end" :side-offset="4">
              <MenuScrollArea>
                <DropdownMenuRadioGroup :model-value="listSort" @update:model-value="setSort">
                  <DropdownMenuRadioItem
                    v-for="sort in sorts"
                    :key="sort.value"
                    :value="sort.value"
                    :class="sortMenu.item"
                  >
                    <DropdownMenuItemIndicator :class="ui.menuIndicator()">
                      <icon-lucide-check />
                    </DropdownMenuItemIndicator>
                    {{ sort.label }}
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </MenuScrollArea>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </AppDropdownMenuRoot>
      </div>
      <div :class="ui.controlRow()">
        <AppSelect
          v-model="authorValue"
          :options="authorOptions"
          :label="text.author"
          placement="over"
          size="xs"
          :ui="selectUI"
          data-command="comments-author"
        />
        <AppSelect
          v-model="pageValue"
          :options="pageOptions"
          :label="text.page"
          placement="over"
          size="xs"
          :ui="selectUI"
          data-command="comments-page"
        />
        <IconButton
          toggle
          :active="listShowResolved"
          :label="text.showResolved"
          :class="ui.controlButton()"
          data-command="comments-show-resolved"
          @click="toggleShowResolved"
        >
          <icon-lucide-circle-check
            :class="[ui.resolvedGlyph(), listShowResolved ? ui.resolvedOn() : '']"
          />
        </IconButton>
      </div>
    </div>

    <!-- Forevector: Paper's plain empty texts, no picture. -->
    <p v-if="listed.length === 0" :class="ui.empty()" data-slot="comments-empty">
      {{ filtered ? text.noMatches : text.empty }}
    </p>
    <ul v-else :class="ui.list()" :aria-label="messages.comments">
      <AppContextMenuRoot v-for="thread in listed" :key="thread.id" :modal="false">
        <AppContextMenuTrigger as-child>
          <CommentListItem
            :thread="thread"
            :active="comments.activeThreadId.value === thread.id"
            :unread="comments.isUnread(thread.id)"
            @select="comments.focusThread(thread.id)"
          >
            <template #actions>
              <IconButton
                v-if="canResolve(thread)"
                :label="thread.resolved ? text.markUnresolved : text.markResolved"
                :class="ui.action()"
                data-command="comment-resolve"
                @click="toggleResolved(thread)"
              >
                <icon-lucide-circle-check
                  :class="[ui.actionGlyph(), thread.resolved ? ui.resolvedMark() : '']"
                />
              </IconButton>
              <AppDropdownMenuRoot :modal="false">
                <DropdownMenuTrigger as-child>
                  <IconButton
                    :label="text.threadActions"
                    :class="ui.action()"
                    data-command="comment-actions"
                  >
                    <icon-lucide-ellipsis :class="ui.actionGlyph()" />
                  </IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuContent :class="menuCls.content" align="end" :side-offset="4">
                    <MenuScrollArea>
                      <CommentActionsMenu :thread="thread" kind="dropdown" />
                    </MenuScrollArea>
                  </DropdownMenuContent>
                </DropdownMenuPortal>
              </AppDropdownMenuRoot>
            </template>
          </CommentListItem>
        </AppContextMenuTrigger>
        <ContextMenuPortal>
          <ContextMenuContent :class="menuCls.content">
            <MenuScrollArea>
              <CommentActionsMenu :thread="thread" kind="context" />
            </MenuScrollArea>
          </ContextMenuContent>
        </ContextMenuPortal>
      </AppContextMenuRoot>
    </ul>
  </section>
</template>
