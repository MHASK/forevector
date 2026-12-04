<script setup lang="ts">
/**
 * Brand in the Design editor's left pane, as the canvas's Brand: its three pages fixed together at
 * the top (Variables, Styles, Components), the one shown lifted, drawn as Aura's sidebar header and
 * primary rows (theme/forevector/left-pane.ts). Variables and Styles cover the canvas full size
 * (DesignBrandWorkspace); Components lists the file's and its libraries' components here, under
 * the pages, beside the canvas they are dragged onto. Memory, the file's rules and pinned style
 * references that agents read, sits under them the same way, so frames can be pinned from the
 * canvas beside it.
 */
import { computed, type Component } from 'vue'
import IconMemory from '~icons/lucide/book-marked'
import IconComponent from '~icons/lucide/component'
import IconStyles from '~icons/lucide/palette'
import IconVariables from '~icons/lucide/variable'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { fvMessages } from '@/app/forevector/messages'
import { brandPage, showBrandPage, type BrandPage } from '@/app/forevector/workspace'
import AssetsPanel from '@/components/assets-panel/AssetsPanel.vue'
import DesignMemoryPane from '@/components/forevector/memory/DesignMemoryPane.vue'
import { sidebar } from '@/theme/forevector/left-pane'

const PAGES: { page: BrandPage; icon: Component }[] = [
  { page: 'variables', icon: IconVariables },
  { page: 'styles', icon: IconStyles },
  { page: 'components', icon: IconComponent },
  { page: 'memory', icon: IconMemory }
]

const memoryMessages = useMessages('panels/memory')
/** Memory is named in the app's language; the older pages keep their English names for now. */
const label = computed(
  () => (page: BrandPage) =>
    page === 'memory' ? memoryMessages.value.title : fvMessages.system.pages[page]
)
</script>

<template>
  <section
    data-test-id="fv-brand-pane"
    class="flex min-h-0 flex-1 flex-col"
    :aria-label="fvMessages.brand.title"
  >
    <div :class="sidebar.header">
      <h2 :class="sidebar.paneTitle">{{ fvMessages.brand.title }}</h2>
    </div>
    <nav :class="sidebar.nav" :aria-label="fvMessages.brand.title">
      <button
        v-for="entry in PAGES"
        :key="entry.page"
        type="button"
        v-test-id="`fv-brand-${entry.page}`"
        :class="sidebar.navItem"
        :aria-current="brandPage === entry.page ? 'page' : undefined"
        @click="showBrandPage(entry.page)"
      >
        <component :is="entry.icon" :class="sidebar.navIcon" aria-hidden="true" />
        <span class="flex-1 truncate">{{ label(entry.page) }}</span>
      </button>
    </nav>
    <div v-if="brandPage === 'components'" class="flex min-h-0 flex-1 flex-col">
      <AssetsPanel />
    </div>
    <DesignMemoryPane v-else-if="brandPage === 'memory'" />
  </section>
</template>
