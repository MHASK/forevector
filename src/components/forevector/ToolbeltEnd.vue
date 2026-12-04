<script setup lang="ts">
import type { Component } from 'vue'
import IconDev from '~icons/lucide/code-xml'
import IconMotion from '~icons/lucide/diamond'
import IconDraw from '~icons/lucide/signature'
import IconDesign from '~icons/lucide/square-mouse-pointer'

import { focusStyles } from '@open-pencil/theme'
import { vTestId } from '@open-pencil/vue/testing'

import { fvMessages as t } from '@/app/forevector/messages'
import {
  editorMode,
  HIDDEN_EDITOR_MODES,
  setEditorMode,
  showLeftPanel,
  type EditorMode
} from '@/app/forevector/workspace'
import Tip from '@/components/ui/overlay/Tip.vue'

const modes = (
  [
    { mode: 'draw', label: t.modes.draw, icon: IconDraw },
    { mode: 'design', label: t.modes.design, icon: IconDesign },
    { mode: 'motion', label: t.modes.motion, icon: IconMotion },
    { mode: 'dev', label: t.modes.dev, icon: IconDev }
  ] satisfies { mode: EditorMode; label: string; icon: Component }[]
).filter((entry) => !HIDDEN_EDITOR_MODES.has(entry.mode))
</script>

<template>
  <!--
    The end of Figma UI3's toolbelt: Ask agent, which opens the chat in the rail's Agents view, then a
    divider and the mode switch (Draw, Design, Motion, Dev Mode). Modes switched off for now
    (`HIDDEN_EDITOR_MODES`) are left out of it.

    Drawn as the measured tool rail draws them: Ask agent is one of the bar's 28px tools (see
    `theme/toolbar.ts`); the divider is a 1px separator 16 tall, the group gap of 12 around it; the
    mode switch is the measured segmented control with icons (as `theme/select/segmented-control.ts`
    draws it): a 24px track of the toggle wash with radius 7 and 1px inside it, cells 28 wide with
    radius 6, gray-3 icons that turn gray-1 under the pointer, and the chosen one standing up on the
    toggle fill under the toggle shadow, icons 14px.
  -->
  <Tip side="top" :label="t.askAgent">
    <button
      type="button"
      data-test-id="fv-toolbelt-actions"
      :aria-label="t.askAgent"
      class="flex size-7 cursor-pointer items-center justify-center rounded-md border-0 text-gray-2 hover:bg-ghost-hover hover:text-gray-1"
      :class="focusStyles.ring"
      @click="showLeftPanel('agents')"
    >
      <icon-lucide-bot class="size-4" />
    </button>
  </Tip>
  <div class="mx-1 h-4 w-px bg-separator" aria-hidden="true" />
  <div
    role="radiogroup"
    :aria-label="t.modes.design"
    class="flex items-stretch rounded-[0.4375rem] bg-toggle p-px"
  >
    <Tip v-for="entry in modes" :key="entry.mode" side="top" :label="entry.label">
      <button
        type="button"
        role="radio"
        v-test-id="`fv-mode-${entry.mode}`"
        :aria-checked="editorMode === entry.mode"
        :aria-label="entry.label"
        class="flex h-5.5 w-7 cursor-pointer items-center justify-center rounded-md text-gray-3 transition-colors hover:text-gray-1 aria-checked:bg-toggle-on aria-checked:text-gray-1 aria-checked:shadow-(--fv-shadow-toggle) motion-reduce:transition-none"
        :class="focusStyles.ringInset"
        @click="setEditorMode(entry.mode)"
      >
        <component :is="entry.icon" class="size-3.5" />
      </button>
    </Tip>
  </div>
</template>
