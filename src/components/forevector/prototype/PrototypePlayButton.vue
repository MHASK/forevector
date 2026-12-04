<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from 'reka-ui'
import { computed } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'
import { formatShortcut } from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { openPrototypePlayer, playerRequest } from '@/app/forevector/prototype/player/open'
import { appMenuShortcut } from '@/app/shell/menu/shortcut'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menu } from '@/components/ui/menu/menu'

import { useCopyPrototypeLink } from './copy-link'
import { usePrototypeLabels } from './labels'
import PrototypePlayer from './PrototypePlayer.vue'

/**
 * Forevector: Play at the top of the right panel, as Figma UI3's: in a design it presents the
 * prototype from the selected frame or the first flow; its menu also offers Preview, which runs
 * the design's live components on the canvas, and Copy prototype link, a link that plays it for
 * whoever opens it (`prototype/link.ts`). A deck keeps Play as Preview.
 */
const store = useEditorStore()
const editor = useMessages('editor')
const { t } = usePrototypeLabels()
const menuUI = menu()
const prototypeLink = useCopyPrototypeLink()

const deck = computed(() => resolveEditorProfile(store.state).filmstrip)
// The view being worked in runs its design, which Preview shows pressed.
const previewing = computed(() => resolveEditorProfile(store.state).live !== null)
const previewLabel = computed(() =>
  editor.value.startPreview({
    shortcut: formatShortcut(appMenuShortcut('toggle-preview')) ?? ''
  })
)

function present() {
  if (previewing.value) store.togglePlay()
  openPrototypePlayer(store)
}
</script>

<template>
  <IconButton
    v-if="deck"
    :label="previewLabel"
    data-test-id="editor-start-preview"
    toggle
    :active="previewing"
    @click="store.togglePlay()"
  >
    <icon-lucide-play class="size-4" />
  </IconButton>
  <div v-else class="flex items-center" data-test-id="prototype-play">
    <IconButton :label="t.present" data-test-id="prototype-present" @click="present">
      <icon-lucide-play class="size-4" />
    </IconButton>
    <AppDropdownMenuRoot>
      <DropdownMenuTrigger
        class="flex h-7 w-4 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-surface"
        :aria-label="t.playOptions"
        data-test-id="prototype-play-options"
      >
        <icon-lucide-chevron-down class="size-3" />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent side="bottom" align="end" :side-offset="4" :class="menuUI.content()">
          <DropdownMenuItem :class="menuUI.item({ justify: 'start' })" @select="present">
            <icon-lucide-monitor-play :class="menuUI.icon()" />
            {{ t.present }}
          </DropdownMenuItem>
          <DropdownMenuItem
            :class="menuUI.item({ justify: 'start' })"
            data-test-id="editor-start-preview"
            @select="store.togglePlay()"
          >
            <icon-lucide-check v-if="previewing" :class="menuUI.icon()" />
            <icon-lucide-eye v-else :class="menuUI.icon()" />
            {{ previewLabel }}
          </DropdownMenuItem>
          <DropdownMenuSeparator :class="menuUI.separator()" />
          <DropdownMenuItem
            :class="menuUI.item({ justify: 'start' })"
            data-test-id="prototype-copy-link"
            @select="prototypeLink.copyFor(store)"
          >
            <icon-lucide-link :class="menuUI.icon()" />
            {{ t.copyPrototypeLink }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>
  </div>
  <Teleport to="body">
    <PrototypePlayer v-if="playerRequest" :key="playerRequest.startId" :request="playerRequest" />
  </Teleport>
</template>
