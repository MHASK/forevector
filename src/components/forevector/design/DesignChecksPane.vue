<script setup lang="ts">
/**
 * Checks in the Design editor's left pane, as the canvas's Checks view: the editor's design lint
 * (DesignCheckPanel), which the right panel's Lint tab held before. A finding selects its layers
 * on the canvas beside it.
 */
import { computed } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'

import { useEditorStore } from '@/app/editor/active-store'
import { fvMessages } from '@/app/forevector/messages'
import DesignCheckPanel from '@/components/design-check/DesignCheckPanel.vue'
import { sidebar } from '@/theme/forevector/left-pane'

const store = useEditorStore()
/** Whether the document has design lint: a board has none, as FigJam has none. */
const lints = computed(() => resolveEditorProfile(store.state).lint)
</script>

<template>
  <section
    data-test-id="fv-checks-pane"
    class="flex min-h-0 flex-1 flex-col"
    :aria-label="fvMessages.checksView.title"
  >
    <!-- Forevector: Aura's sidebar header (theme/forevector/left-pane.ts), as Brand heads its view. -->
    <div :class="sidebar.header">
      <h2 :class="sidebar.paneTitle">{{ fvMessages.checksView.title }}</h2>
    </div>
    <DesignCheckPanel v-if="lints" :active="true" />
  </section>
</template>
