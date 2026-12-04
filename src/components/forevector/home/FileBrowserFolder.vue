<script setup lang="ts">
import { ContextMenuContent, ContextMenuItem, ContextMenuPortal } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import AppContextMenuRoot from '@/components/ui/menu/AppContextMenuRoot.vue'
import AppContextMenuTrigger from '@/components/ui/menu/AppContextMenuTrigger.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import documentEntryTheme, { documentMenu } from '@/theme/home/document-entry'

import { fileBrowser } from './ui'

/**
 * Forevector: a project as the reference dashboard's folder card, a 48px row in the files' grid
 * with its mark and name only, or a row in the list with what it holds. Drawn as a file's entry
 * is, so cards and rows of both kinds line up. No star on the card, as the reference has none: a
 * starred project shows a star after its name, and its menu (right-click, Shift+F10 or the Menu
 * key) opens it or stars it, as a file card's does.
 */
const {
  name,
  metadata,
  previewURL = null,
  view = 'grid',
  starred
} = defineProps<{
  name: string
  /** What it holds, such as how many files, or where it is. */
  metadata: string
  previewURL?: string | null
  view?: 'grid' | 'list'
  /** Whether it is starred; left out, it has no star. */
  starred?: boolean
}>()
const emit = defineEmits<{ open: []; star: [] }>()

const entry = tv(documentEntryTheme)
const styles = computed(() => entry({ view, shape: 'folder' }))
const ui = fileBrowser()
const menuUI = useMenuUI(documentMenu)
const files = useMessages('files')
const starLabel = computed(() =>
  starred ? files.value.removeFromStarred : files.value.addToStarred
)

function openMenuFromKeys(event: KeyboardEvent) {
  if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
  event.preventDefault()
  const target = event.currentTarget as HTMLElement
  const box = target.getBoundingClientRect()
  target.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: box.left + box.width / 2,
      clientY: box.top + box.height / 2
    })
  )
}
</script>

<template>
  <div data-slot="folder-entry" :class="styles.root()">
    <AppContextMenuRoot>
      <AppContextMenuTrigger as="div" :class="styles.surface()">
        <button
          type="button"
          data-slot="trigger"
          :class="styles.trigger()"
          @click="emit('open')"
          @keydown="openMenuFromKeys"
        >
          <span v-if="view === 'grid'" :class="styles.preview()">
            <img v-if="previewURL" :src="previewURL" alt="" :class="styles.image()" />
            <icon-lucide-folder v-else :class="styles.fallback()" />
          </span>
          <icon-lucide-folder v-else :class="[styles.icon(), 'text-muted']" aria-hidden="true" />
          <span :class="styles.body()">
            <span :class="styles.title()">
              <icon-lucide-folder
                v-if="view === 'grid'"
                :class="[styles.kind(), 'text-muted']"
                aria-hidden="true"
              />
              <span :class="styles.name()">{{ name }}</span>
              <icon-lucide-star
                v-if="starred"
                data-test-id="home-folder-starred"
                role="img"
                :aria-label="files.starred"
                :class="styles.star()"
              />
            </span>
            <span :class="styles.metadata()">{{ metadata }}</span>
          </span>
          <span v-if="view === 'list'" :class="styles.trailingMetadata()">{{ metadata }}</span>
        </button>
        <span v-if="view === 'list'" :class="ui.rowEnd()" aria-hidden="true" />
      </AppContextMenuTrigger>
      <ContextMenuPortal>
        <ContextMenuContent :class="menuUI.content">
          <ContextMenuItem :class="menuUI.item" @select="emit('open')">
            {{ files.cardOpen }}
          </ContextMenuItem>
          <ContextMenuItem
            v-if="starred !== undefined"
            :class="menuUI.item"
            data-test-id="home-folder-star"
            @select="emit('star')"
          >
            {{ starLabel }}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenuPortal>
    </AppContextMenuRoot>
  </div>
</template>
