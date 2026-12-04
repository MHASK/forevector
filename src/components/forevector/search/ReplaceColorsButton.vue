<script setup lang="ts">
import { computed, shallowRef } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import IconButton from '@/components/ui/button/IconButton.vue'

import ColorReplaceDialog from './ColorReplaceDialog.vue'

/**
 * Forevector: Selection colors' header button that opens Replace color on the selection, to give
 * a colour a variable or another colour beyond the selection too. A document open read-only has
 * none.
 */
const t = useMessages('panels/search')
const store = useEditorStore()
const edits = computed(() => resolveEditorProfile(store.state).edits)
const open = shallowRef(false)
</script>

<template>
  <template v-if="edits">
    <IconButton
      :label="t.replaceColors"
      data-test-id="selection-colors-replace"
      @click="open = true"
    >
      <icon-lucide-replace class="size-3.5" />
    </IconButton>
    <ColorReplaceDialog v-model:open="open" initial-scope="selection" />
  </template>
</template>
