<script setup lang="ts">
/**
 * The row above the right panel's tabs, as Figma UI3's: 48px tall with no line under it, its
 * buttons 32px squares 8 from the end. Figma puts the avatar and Share here too; Forevector leaves
 * them to the workspace, so the row holds Present (decks) and Play, which runs the design.
 */
import { computed } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'
import { formatShortcut } from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { appMenuShortcut } from '@/app/shell/menu/shortcut'
import PresentButton from '@/components/slides/present/PresentButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'

const store = useEditorStore()
const editor = useMessages('editor')
// The view being worked in runs its design, which the Play button shows pressed.
const previewing = computed(() => resolveEditorProfile(store.state).live !== null)
</script>

<template>
  <div
    data-test-id="fv-panel-top-bar"
    class="flex h-12 shrink-0 items-center justify-end gap-1 border-s border-border bg-panel pe-2 [&_[data-slot=icon-button]]:size-8 [&_[data-slot=icon-button]]:rounded-[0.3125rem] [&_[data-slot=icon-button]]:text-surface"
  >
    <PresentButton />
    <IconButton
      :label="
        editor.startPreview({
          shortcut: formatShortcut(appMenuShortcut('toggle-preview')) ?? ''
        })
      "
      data-test-id="editor-start-preview"
      toggle
      :active="previewing"
      @click="store.togglePlay()"
    >
      <icon-lucide-play class="size-4" />
    </IconButton>
  </div>
</template>
