<script setup lang="ts">
import { ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { personAuthor } from '@/app/forevector/memory/author'
import { createScriptLayer } from '@/app/forevector/script/run'
import IconButton from '@/components/ui/button/IconButton.vue'

const { source, before } = defineProps<{
  source: string
  before?: () => Promise<void>
}>()
const emit = defineEmits<{ failed: [error: string] }>()

const store = useEditorStore()
const code = useMessages('code')
const keeping = ref(false)

async function keep() {
  if (keeping.value || !source.trim()) return
  keeping.value = true
  try {
    await before?.()
    const result = await createScriptLayer(store, {
      source,
      replaceIds: [...store.state.selectedIds],
      by: personAuthor(store),
      label: 'Keep as script layer'
    })
    if (!result.ok) emit('failed', result.error)
  } finally {
    keeping.value = false
  }
}
</script>

<template>
  <!-- Forevector: makes the Design JSX a script layer (`src/app/forevector/script/run.ts`). -->
  <IconButton
    :label="code.keepAsScript"
    size="xs"
    side="top"
    :disabled="keeping || !source.trim()"
    data-test-id="code-panel-keep-script"
    @click="keep"
  >
    <icon-lucide-square-code class="size-3" />
  </IconButton>
</template>
