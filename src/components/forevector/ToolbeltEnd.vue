<script setup lang="ts">
/**
 * The end of Figma UI3's toolbelt: Ask agent, which opens the chat in the rail's Agents view, then a
 * full-height divider and the mode switch (Draw, Design, Motion, Dev Mode) on a 2px-inset track.
 */
import type { Component } from 'vue'
import IconDev from '~icons/lucide/code-xml'
import IconMotion from '~icons/lucide/diamond'
import IconDraw from '~icons/lucide/signature'
import IconDesign from '~icons/lucide/square-mouse-pointer'

import { vTestId } from '@open-pencil/vue/testing'

import { fvMessages as t } from '@/app/forevector/messages'
import {
  editorMode,
  setEditorMode,
  showLeftPanel,
  type EditorMode
} from '@/app/forevector/workspace'
import Tip from '@/components/ui/overlay/Tip.vue'

const modes: { mode: EditorMode; label: string; icon: Component }[] = [
  { mode: 'draw', label: t.modes.draw, icon: IconDraw },
  { mode: 'design', label: t.modes.design, icon: IconDesign },
  { mode: 'motion', label: t.modes.motion, icon: IconMotion },
  { mode: 'dev', label: t.modes.dev, icon: IconDev }
]
</script>

<template>
  <Tip side="top" :label="t.askAgent">
    <button
      type="button"
      data-test-id="fv-toolbelt-actions"
      :aria-label="t.askAgent"
      class="flex size-8 cursor-pointer items-center justify-center rounded-[0.3125rem] text-surface hover:bg-hover"
      @click="showLeftPanel('agents')"
    >
      <icon-lucide-message-square class="size-4.5 stroke-[1.5]" />
    </button>
  </Tip>
  <div class="-my-2 h-12 w-px self-stretch bg-border" aria-hidden="true" />
  <div
    role="radiogroup"
    :aria-label="t.modes.design"
    class="flex h-8 items-center rounded-[0.3125rem] bg-panel-field-hover p-0.5"
  >
    <Tip v-for="entry in modes" :key="entry.mode" side="top" :label="entry.label">
      <button
        type="button"
        role="radio"
        v-test-id="`fv-mode-${entry.mode}`"
        :aria-checked="editorMode === entry.mode"
        :aria-label="entry.label"
        class="flex h-7 w-7.5 cursor-pointer items-center justify-center rounded-[0.25rem] text-muted hover:text-surface aria-checked:bg-panel aria-checked:text-primary"
        @click="setEditorMode(entry.mode)"
      >
        <component :is="entry.icon" class="size-4 stroke-[1.5]" />
      </button>
    </Tip>
  </div>
</template>
