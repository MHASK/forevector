<script setup lang="ts">
/**
 * The canvas's right panel: Properties, Code and Tweaks (the layers are in the left sidebar, as in
 * Figma). With nothing selected it says so; an artboard, a note, or an element each get their own properties.
 */
import { computed } from 'vue'

import { cssColorToHex, computed as computedStyle } from '@/app/forevector/canvas/inspect'
import { isRegion } from '@/app/forevector/canvas/notes'
import {
  boardSpec,
  boardTop,
  commit,
  editManifest,
  markManifestChanged,
  panelOpen,
  panelTab,
  project,
  readOnly,
  revision,
  scan,
  selectedBoard,
  selectedElement,
  selectedNote,
  type PanelTab
} from '@/app/forevector/canvas/state'

import CanvasCodeTab from './CanvasCodeTab.vue'
import CanvasElementProps from './CanvasElementProps.vue'
import ColorField from './fields/ColorField.vue'
import ExportProps from './fields/ExportProps.vue'
import IconToggle from './fields/IconToggle.vue'
import PropField from './fields/PropField.vue'
import PropRow from './fields/PropRow.vue'
import PropSection from './fields/PropSection.vue'
import NoteProps from './props/NoteProps.vue'
import RegionProps from './props/RegionProps.vue'

const TABS: { id: PanelTab; label: string }[] = [
  { id: 'properties', label: 'Properties' },
  { id: 'code', label: 'Code' },
  { id: 'tweaks', label: 'Tweaks' }
]

const board = computed(() => {
  void revision.value
  const name = selectedBoard.value
  if (!name || selectedElement.value) return null
  const spec = boardSpec(name)
  if (!spec) return null
  const root = boardTop(name)[0] as HTMLElement | undefined
  return {
    name,
    spec,
    root: root ?? null,
    background: root ? cssColorToHex(computedStyle(root).backgroundColor) : null
  }
})

function setBoard(key: 'x' | 'y' | 'w' | 'h', value: string) {
  const current = board.value
  const number = Math.round(Number.parseFloat(value))
  if (!current || !Number.isFinite(number)) return
  current.spec[key] = key === 'w' || key === 'h' ? Math.max(1, number) : number
  // An artboard whose page sets its own size follows the artboard's.
  if ((key === 'w' || key === 'h') && current.root) {
    const axis = key === 'w' ? 'width' : 'height'
    if (current.root.style.getPropertyValue(axis)) {
      current.root.style.setProperty(axis, `${current.spec[key]}px`)
      commit(current.name)
    }
  }
  markManifestChanged()
}

function setBoardTitle(title: string) {
  const current = board.value
  if (!current || !title) return
  current.spec.title = title
  markManifestChanged()
}

/** Marks the artboard as one state of a component, as a Storybook story is; empty clears it. */
function setBoardStory(key: 'component' | 'state', value: string) {
  const current = board.value
  if (!current) return
  const text = value.trim()
  editManifest((open) => {
    const spec = open.manifest.boards[current.name]
    if (!spec) return
    if (text) spec[key] = text
    else if (key === 'component') delete spec.component
    else delete spec.state
  })
}

function setBoardBackground(color: string | null) {
  const current = board.value
  if (!current?.root) return
  if (color) current.root.style.setProperty('background', color)
  else current.root.style.removeProperty('background')
  commit(current.name)
}

const note = computed(() => {
  void revision.value
  const id = selectedNote.value
  const spec = id ? project.value?.manifest.notes[id] : null
  return id && spec ? { id, spec } : null
})

/** The Properties tab is locked for someone who may only view; Code and Export stay open. */
const locked = computed(() => readOnly.value && panelTab.value === 'properties')
const nothing = computed(() => !selectedBoard.value && !selectedNote.value)
</script>

<template>
  <aside
    class="flex w-[15.0625rem] shrink-0 flex-col overflow-hidden border-s border-[#444] bg-[#2c2c2c]"
    aria-label="Properties"
  >
    <div class="flex h-10 shrink-0 items-center gap-0.5 ps-2 pe-2">
      <button
        v-for="tab in TABS"
        :key="tab.id"
        type="button"
        class="h-6 rounded-[0.3125rem] px-2 text-[0.6875rem] font-[550]"
        :class="panelTab === tab.id ? 'bg-[#383838] text-white' : 'text-white/70 hover:text-white'"
        :aria-pressed="panelTab === tab.id"
        @click="panelTab = tab.id"
      >
        {{ tab.label }}
      </button>
      <button
        type="button"
        class="ms-auto grid size-6 place-items-center rounded-[0.3125rem] text-white/70 hover:bg-white/[0.06]"
        aria-label="Close panel"
        @click="panelOpen = false"
      >
        <icon-lucide-x class="size-3.5" />
      </button>
    </div>

    <template v-if="panelTab !== 'tweaks'">
      <div class="min-h-0 flex-1 overflow-y-auto">
        <!-- A viewer reads every value and changes none, as in Figma's view-only files. -->
        <fieldset class="contents" :disabled="locked">
          <div
            v-if="nothing"
            class="flex h-full flex-col items-center justify-center gap-0.5 border-t border-[#444] px-6 text-center"
          >
            <p class="text-[0.6875rem] font-[550] text-white/80">Nothing selected</p>
            <p class="text-[0.6875rem] text-white/50">
              {{
                readOnly
                  ? 'Click any element in an artboard to inspect it here.'
                  : 'Click any element in an artboard to edit it here.'
              }}
            </p>
          </div>

          <template v-else-if="panelTab === 'code'">
            <CanvasCodeTab v-if="selectedElement" />
            <p v-else class="border-t border-[#444] px-4 py-3 text-[0.6875rem] text-white/50">
              Select an element inside an artboard to see its CSS.
            </p>
          </template>

          <CanvasElementProps v-else-if="selectedElement" />

          <template v-else-if="board">
            <div class="flex h-12 items-center ps-4 pe-2">
              <h2 class="min-w-0 flex-1 truncate text-[0.8125rem] leading-[1.375rem] font-[550]">
                {{ board.spec.title ?? board.name }}
              </h2>
            </div>
            <PropSection label="Artboard">
              <PropRow label="Name">
                <PropField
                  class="col-span-2"
                  :value="board.spec.title ?? board.name"
                  label="Artboard name"
                  @commit="setBoardTitle"
                />
              </PropRow>
              <PropRow label="Position">
                <PropField
                  :value="String(board.spec.x)"
                  label="X"
                  @commit="(v) => setBoard('x', v)"
                >
                  <template #icon>X</template>
                </PropField>
                <PropField
                  :value="String(board.spec.y)"
                  label="Y"
                  @commit="(v) => setBoard('y', v)"
                >
                  <template #icon>Y</template>
                </PropField>
              </PropRow>
            </PropSection>
            <PropSection label="Layout">
              <PropRow label="Dimensions">
                <PropField
                  :value="String(board.spec.w)"
                  label="Width"
                  @commit="(v) => setBoard('w', v)"
                >
                  <template #icon>W</template>
                </PropField>
                <PropField
                  :value="String(board.spec.h)"
                  label="Height"
                  @commit="(v) => setBoard('h', v)"
                >
                  <template #icon>H</template>
                </PropField>
              </PropRow>
            </PropSection>
            <PropSection label="Component">
              <PropRow :label="['Component', 'State']">
                <PropField
                  :value="board.spec.component ?? ''"
                  label="Component"
                  placeholder="None"
                  @commit="(v) => setBoardStory('component', v)"
                />
                <PropField
                  :value="board.spec.state ?? ''"
                  label="State"
                  placeholder="Default"
                  @commit="(v) => setBoardStory('state', v)"
                />
              </PropRow>
            </PropSection>
            <PropSection label="Fill" :empty="!board.background">
              <template #actions>
                <IconToggle
                  v-if="!board.background"
                  label="Add fill"
                  @click="setBoardBackground('#FFFFFF')"
                >
                  <icon-lucide-plus class="size-3.5" />
                </IconToggle>
              </template>
              <PropRow>
                <ColorField
                  class="col-span-2"
                  :value="board.background"
                  :theme="scan.colors"
                  @commit="setBoardBackground"
                />
                <IconToggle label="Remove fill" @click="setBoardBackground(null)">
                  <icon-lucide-minus class="size-3.5" />
                </IconToggle>
              </PropRow>
            </PropSection>
            <ExportProps v-if="!locked" :board="board.name" />
          </template>

          <RegionProps v-else-if="note && isRegion(note.spec)" :id="note.id" />
          <NoteProps v-else-if="note" :id="note.id" />
        </fieldset>
        <ExportProps
          v-if="locked && selectedBoard && !selectedNote"
          :board="selectedBoard"
          :element="selectedElement"
        />
      </div>
    </template>

    <div v-else class="border-t border-[#444] px-4 py-3 text-[0.6875rem] leading-4 text-white/60">
      This design has no adjustable controls yet. Ask your agent for the knobs you want (colors,
      sizes, copy variants) and it adds them here as tweaks bound to the artboard.
    </div>
  </aside>
</template>
