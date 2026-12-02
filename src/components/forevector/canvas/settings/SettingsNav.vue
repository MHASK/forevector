<script setup lang="ts">
/**
 * The Settings view's left pane: its pages, and under Code the places the variables are used,
 * as the Brand view nests collections under Variables.
 */
import { type Component } from 'vue'
import IconBot from '~icons/lucide/bot'
import IconCode from '~icons/lucide/code-xml'
import IconLibrary from '~icons/lucide/library'
import IconSettings from '~icons/lucide/settings-2'

import { CODE_FORMATS } from '@/app/forevector/canvas/brand/variables'
import {
  codeTarget,
  settingsPage,
  type CodeTarget,
  type SettingsPage
} from '@/app/forevector/canvas/settings'
import { fvMessages } from '@/app/forevector/messages'

import CanvasSidePane from '../CanvasSidePane.vue'
import { NAV_ROW, navTint } from '../system/ui'

const { maxWidth } = defineProps<{ maxWidth: number }>()
const t = fvMessages.settingsView

const PAGES: { page: SettingsPage; icon: Component }[] = [
  { page: 'general', icon: IconSettings },
  { page: 'libraries', icon: IconLibrary },
  { page: 'code', icon: IconCode },
  { page: 'agents', icon: IconBot }
]
const TARGETS: CodeTarget[] = ['artboards', ...CODE_FORMATS.map((each) => each.id), 'ci', 'studio']
</script>

<template>
  <CanvasSidePane :heading="t.title" :max-width="maxWidth">
    <template v-for="entry in PAGES" :key="entry.page">
      <button
        type="button"
        :class="[NAV_ROW, navTint(settingsPage === entry.page && entry.page !== 'code')]"
        :aria-current="settingsPage === entry.page ? 'page' : undefined"
        @click="settingsPage = entry.page"
      >
        <component :is="entry.icon" class="size-3.5 shrink-0 text-white/55" aria-hidden="true" />
        <span class="flex-1 truncate">{{ t.pages[entry.page] }}</span>
      </button>
      <template v-if="entry.page === 'code' && settingsPage === 'code'">
        <button
          v-for="target in TARGETS"
          :key="target"
          type="button"
          :class="[NAV_ROW, 'ps-8', navTint(codeTarget === target)]"
          :aria-current="codeTarget === target ? 'page' : undefined"
          @click="codeTarget = target"
        >
          <span class="flex-1 truncate">{{ t.targets[target] }}</span>
        </button>
      </template>
    </template>
  </CanvasSidePane>
</template>
