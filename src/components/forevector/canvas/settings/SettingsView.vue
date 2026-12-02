<script setup lang="ts">
/**
 * The Settings view, full size where the canvas sits: a title bar naming the page, and the page.
 */
import { computed, defineAsyncComponent, type Component } from 'vue'

import { brandError } from '@/app/forevector/canvas/brand/store'
import { tokensError } from '@/app/forevector/canvas/brand/token/store'
import { codeTarget, settingsPage, type SettingsPage } from '@/app/forevector/canvas/settings'
import { fvMessages } from '@/app/forevector/messages'

import SettingsGeneral from './SettingsGeneral.vue'

const t = fvMessages.settingsView

const PAGES: Record<SettingsPage, Component> = {
  general: SettingsGeneral,
  libraries: defineAsyncComponent(() => import('./SettingsLibraries.vue')),
  code: defineAsyncComponent(() => import('./SettingsCode.vue')),
  agents: defineAsyncComponent(() => import('./SettingsAgents.vue'))
}

const title = computed(() =>
  settingsPage.value === 'code' ? t.targets[codeTarget.value] : t.pages[settingsPage.value]
)
</script>

<template>
  <section
    class="absolute inset-0 z-30 flex flex-col bg-[#2c2c2c] text-white/90"
    :aria-label="t.title"
  >
    <header class="flex h-10 shrink-0 items-center gap-2 border-b border-[#444] ps-4 pe-2">
      <h2 class="text-[0.75rem] font-semibold text-white">
        <span v-if="settingsPage === 'code'" class="font-normal text-white/50">
          {{ t.pages.code }} /
        </span>
        {{ title }}
      </h2>
    </header>
    <p
      v-if="tokensError || brandError"
      class="flex h-8 shrink-0 items-center gap-2 border-b border-white/[0.07] bg-[#f24822]/10 px-4 text-[0.6875rem] text-[#ff8a70]"
      role="alert"
    >
      Could not save or read the design system: {{ tokensError || brandError }}
    </p>
    <div class="min-h-0 flex-1 overflow-auto">
      <component :is="PAGES[settingsPage]" />
    </div>
  </section>
</template>
