<script setup lang="ts">
import { useLocalStorage } from '@vueuse/core'
import { useRouter } from 'vue-router'
import IconFolder from '~icons/lucide/folder'

import { errorMessage } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'

import { useHomeStarred } from '@/app/forevector/starred'
import { starredKind, type StarredEntry } from '@/app/forevector/starred/items'
import { openStarred } from '@/app/forevector/starred/open'
import { useNotificationMessages } from '@/app/i18n/notifications'
import { toast } from '@/app/shell/ui'
import { DOCUMENT_KIND_ICONS } from '@/components/document/kinds'
import IconButton from '@/components/ui/button/IconButton.vue'

import { fileBrowser } from './ui'

/**
 * Forevector: the sidebar's Starred, as Figma's: a section that folds, listing the starred files
 * and projects newest star first, each opening where it lives; a star on its row takes it off.
 * It folds as Aura's sidebar groups do, from its title row with the chevron at the row's end.
 */
const open = useLocalStorage('forevector:home-starred-open', true)
const ui = fileBrowser()
const files = useMessages('files')
const notifications = useNotificationMessages()
const router = useRouter()
const stars = useHomeStarred()

function mark(entry: StarredEntry) {
  const kind = starredKind(entry)
  if (kind === 'folder') return IconFolder
  return kind ? DOCUMENT_KIND_ICONS[kind] : DOCUMENT_KIND_ICONS.design
}
const keyOf = (entry: StarredEntry) => `${entry.source}:${entry.item.type}:${entry.item.id}`

// Straight from the click: a file picked in the browser asks for access only then.
function openEntry(entry: StarredEntry) {
  openStarred(entry, {
    goToCanvas: (path = '/canvas') => router.push(path)
  }).catch((error: unknown) =>
    toast.error(
      notifications.value.openFileFailed({ name: entry.item.name, error: errorMessage(error) })
    )
  )
}
</script>

<template>
  <section :class="ui.starred()" data-test-id="home-starred">
    <button
      type="button"
      :class="ui.starredHead()"
      :aria-expanded="open"
      data-test-id="home-starred-toggle"
      @click="open = !open"
    >
      <span :class="ui.label()">{{ files.starred }}</span>
      <icon-lucide-chevron-down :class="ui.starredCaret()" :data-open="open" aria-hidden="true" />
    </button>
    <template v-if="open">
      <ul v-if="stars.entries.value.length" :class="ui.starredItems()">
        <li v-for="entry in stars.entries.value" :key="keyOf(entry)" :class="ui.itemRow()">
          <button
            type="button"
            :class="ui.item()"
            data-test-id="home-starred-item"
            @click="openEntry(entry)"
          >
            <component :is="mark(entry)" :class="ui.icon()" aria-hidden="true" />
            <span :class="ui.label()">{{ entry.item.name }}</span>
          </button>
          <IconButton
            :label="files.removeFromStarred"
            size="xs"
            :class="ui.itemAction()"
            @click="stars.unstar(entry)"
          >
            <icon-lucide-star class="size-3.5 fill-current" />
          </IconButton>
        </li>
      </ul>
      <p v-else :class="ui.starredEmpty()">{{ files.noStarred }}</p>
    </template>
  </section>
</template>
