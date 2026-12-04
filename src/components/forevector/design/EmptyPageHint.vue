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
import { resolvedAppTheme } from '@/app/shell/theme'
import { emptyPageHintTheme } from '@/theme/forevector/empty-page-hint'

const store = useEditorStore()
const editor = useMessages('editor')
const hintTheme = tv(emptyPageHintTheme)
const ui = computed(() => {
  const lightPage = readableForeground(store.state.pageColor) === BLACK
  return hintTheme({ inverse: lightPage !== (resolvedAppTheme.value === 'light') })
})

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
    <!-- Forevector: a brand-new page says how to draw its first frame, in plain words. It goes as
         soon as the page holds anything, and shows only where a key draws a frame (not on a
         board, a deck's own keys, or a file opened to view). -->
    <p :class="ui.hint()">
      {{ hint.before }}<kbd :class="ui.key()">{{ frameKey }}</kbd
      >{{ hint.after }}
    </p>
  </div>
</template>
