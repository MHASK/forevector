<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { presenceInk } from '@open-pencil/core/canvas'
import { colorToCSS } from '@open-pencil/scene-graph/color'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { frameEditorsOf } from '@/app/forevector/activity/editing'
import { bevelCSS } from '@/app/forevector/presence/bevel'
import { initials } from '@/app/presence/initials'
import AgentLogo from '@/components/forevector/ai/AgentLogo.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import editingTheme from '@/theme/forevector/presence/editing'

const { nodeId } = defineProps<{ nodeId: string }>()

const FACE_RING = '0 0 0 1.5px var(--color-panel)'

const store = useEditorStore()
const t = useMessages('work/activity')
const ui = tv(editingTheme)()
const editors = computed(() =>
  (frameEditorsOf(store).value.get(nodeId)?.slice(0, 2) ?? []).map((editor) => ({
    ...editor,
    label: t.value.editingNow({ name: editor.name }),
    face: {
      ...bevelCSS(editor.color, { ring: FACE_RING }),
      color: colorToCSS(presenceInk(editor.color))
    }
  }))
)
</script>

<template>
  <!-- Forevector: who is editing inside the frame, as small faces in their colours in the canvas's
       bevel, the canvas's editing tabs in the Layers row; the name shows on hover. An agent's face
       is the logo of the AI system it is, or the app's agent mark. -->
  <span v-if="editors.length > 0" data-test-id="layers-item-editing" :class="ui.root()">
    <Tip v-for="editor in editors" :key="editor.name" lazy :label="editor.label">
      <span
        role="img"
        :aria-label="editor.label"
        :data-agent="editor.agent || undefined"
        :class="ui.face({ agent: editor.agent })"
        :style="editor.face"
      >
        <AgentLogo v-if="editor.agent" :logo="editor.logo" :class="ui.mark()" />
        <template v-else>{{ initials(editor.name) }}</template>
      </span>
    </Tip>
  </span>
</template>
