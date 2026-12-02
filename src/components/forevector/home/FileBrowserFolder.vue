<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import iconButtonTheme from '@/theme/button/icon-button'
import documentEntryTheme from '@/theme/home/document-entry'

import { fileBrowser } from './ui'

/**
 * Forevector: a project as Figma's file browser shows a folder: a card with its newest file's
 * preview, or a row in the list, named over what it holds. Drawn as a file's entry is, so cards and
 * rows of both kinds line up. A card has a star at its top right, as a file's has.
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
const iconButton = tv(iconButtonTheme)
const styles = computed(() => entry({ view, menu: false }))
const ui = fileBrowser()
const files = useMessages('files')
const starLabel = computed(() =>
  starred ? files.value.removeFromStarred : files.value.addToStarred
)
</script>

<template>
  <div data-slot="folder-entry" :class="styles.root()">
    <div :class="styles.surface()">
      <button type="button" :class="styles.trigger()" @click="emit('open')">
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
          </span>
          <span :class="styles.metadata()">{{ metadata }}</span>
        </span>
        <span v-if="view === 'list'" :class="styles.trailingMetadata()">{{ metadata }}</span>
      </button>
      <button
        v-if="starred !== undefined && view === 'grid'"
        type="button"
        :aria-label="starLabel"
        :aria-pressed="starred"
        :data-starred="starred"
        data-test-id="home-folder-star"
        :class="iconButton({ size: 'xs', class: styles.star() })"
        @click="emit('star')"
      >
        <icon-lucide-star :class="['size-3.5', starred && 'fill-current']" />
      </button>
      <span v-if="view === 'list'" :class="ui.rowEnd()" aria-hidden="true" />
    </div>
  </div>
</template>
