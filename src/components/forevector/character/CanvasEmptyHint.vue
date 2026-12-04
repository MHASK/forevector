<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'
import { readableForeground } from '@open-pencil/scene-graph/color'
import { BLACK } from '@open-pencil/scene-graph/constants'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import { toolShortcutLabels } from '@/app/editor/toolbar/shortcuts'
import { EMPTY_CANVAS_STILL, emptyCanvasFrame } from '@/app/forevector/character/empty-canvas'
import { resolvedAppTheme } from '@/app/shell/theme'
import { useToolLabels } from '@/components/toolbar/labels'
import { canvasEmptyHintTheme } from '@/theme/forevector/editor-character'

import AsciiArt from './AsciiArt.vue'

/**
 * Forevector: a brand-new page shows the one gesture that starts everything: a frame dragged
 * out, its size live in the accent, and the key that draws one. It goes as soon as the page holds
 * anything, and shows only where that key draws a frame (not on a board, a deck's own keys, or a
 * file opened to view).
 */
const store = useEditorStore()
const editor = useMessages('editor')
const tools = useToolLabels()
const hintTheme = tv(canvasEmptyHintTheme)
/** Its ink follows the page's colour, as the minimap's frame does, not only the app's theme. */
const ui = computed(() => {
  const lightPage = readableForeground(store.state.pageColor) === BLACK
  return hintTheme({ inverse: lightPage !== (resolvedAppTheme.value === 'light') })
})

/** The key that picks the Frame tool here, if one does. */
const frameKey = computed(
  () => toolShortcutLabels(resolveEditorProfile(store.state).toolKeys).FRAME
)
const empty = useSceneComputed(
  () => store.graph.getChildren(store.state.currentPageId).length === 0
)
const shown = computed(
  () =>
    empty.value && frameKey.value !== '' && !store.state.preparation && !store.state.presentation
)
const frame = computed(() => emptyCanvasFrame(`${tools.value.FRAME} 1`))

/** The hint around the key, which it sets apart; the key goes in as a mark to split at. */
const KEY_MARK = '\u0000'
const hint = computed(() => {
  const [before = '', after = ''] = editor.value
    .emptyCanvasHint({ shortcut: KEY_MARK })
    .split(KEY_MARK)
  return { before, after }
})
</script>

<template>
  <div v-if="shown" :class="ui.root()" data-test-id="canvas-empty-hint">
    <AsciiArt :class="ui.art()" :frame="frame" :size="7" :still="EMPTY_CANVAS_STILL" />
    <p :class="ui.hint()">
      {{ hint.before }}<kbd :class="ui.key()">{{ frameKey }}</kbd
      >{{ hint.after }}
    </p>
  </div>
</template>
