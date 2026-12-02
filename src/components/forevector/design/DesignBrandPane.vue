<script setup lang="ts">
/**
 * Brand in the Design editor's left pane, as the canvas's Brand: its three pages fixed together at
 * the top (Variables, Styles, Components), the one shown tinted. Variables and Styles cover the
 * canvas full size (DesignBrandWorkspace); Components lists the file's and its libraries'
 * components here, under the pages, beside the canvas they are dragged onto.
 */
import type { Component } from 'vue'
import IconComponent from '~icons/lucide/component'
import IconStyles from '~icons/lucide/palette'
import IconVariables from '~icons/lucide/variable'

import { fvMessages } from '@/app/forevector/messages'
import { brandPage, showBrandPage, type BrandPage } from '@/app/forevector/workspace'
import AssetsPanel from '@/components/assets-panel/AssetsPanel.vue'

import DesignPaneHeader from './DesignPaneHeader.vue'

const PAGES: { page: BrandPage; icon: Component }[] = [
  { page: 'variables', icon: IconVariables },
  { page: 'styles', icon: IconStyles },
  { page: 'components', icon: IconComponent }
]

/** Figma's sidebar rows: a 24px pill in a 32px row; the one shown on color-bg-secondary, bold. */
const row =
  'mx-1.5 my-0.5 flex h-6 w-[calc(100%-0.75rem)] cursor-default items-center gap-2 rounded-[0.3125rem] px-2.5 text-start text-2xs text-surface outline-none hover:bg-hover/60 focus-visible:ring-1 focus-visible:ring-panel-focus aria-[current=page]:bg-hover aria-[current=page]:font-semibold'
</script>

<template>
  <section
    data-test-id="fv-brand-pane"
    class="flex min-h-0 flex-1 flex-col"
    :aria-label="fvMessages.brand.title"
  >
    <DesignPaneHeader :heading="fvMessages.brand.title" />
    <nav class="flex shrink-0 flex-col pb-1" :aria-label="fvMessages.brand.title">
      <button
        v-for="entry in PAGES"
        :key="entry.page"
        type="button"
        v-test-id="`fv-brand-${entry.page}`"
        :class="row"
        :aria-current="brandPage === entry.page ? 'page' : undefined"
        @click="showBrandPage(entry.page)"
      >
        <component :is="entry.icon" class="size-3.5 shrink-0 text-muted" aria-hidden="true" />
        <span class="flex-1 truncate">{{ fvMessages.system.pages[entry.page] }}</span>
      </button>
    </nav>
    <div
      v-if="brandPage === 'components'"
      class="flex min-h-0 flex-1 flex-col border-t border-border"
    >
      <AssetsPanel />
    </div>
  </section>
</template>
