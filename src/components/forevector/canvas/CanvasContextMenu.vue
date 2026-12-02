<script setup lang="ts">
/**
 * The canvas's right-click menu, as Figma's: for an element, copy, paste, duplicate, delete,
 * layer order, frame selection, show or hide, select its parent, and copy it as code or an image;
 * for an artboard, the same where they apply and zoom to it; on the empty canvas, paste and zoom.
 * A right click inside an artboard reaches it from the viewport, which selects what was clicked.
 */
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger
} from 'reka-ui'
import { computed, shallowRef } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'

import {
  canPaste,
  copySelection,
  deleteSelected,
  duplicateSelection,
  frameSelection,
  isHidden,
  paste,
  reorderSelection,
  toggleHidden
} from '@/app/forevector/canvas/arrange'
import {
  addVariant,
  componentName,
  createComponent,
  removeComponent
} from '@/app/forevector/canvas/components'
import { copySubjectAs } from '@/app/forevector/canvas/export'
import { isRegion, isTitle, turnNote } from '@/app/forevector/canvas/notes'
import {
  project,
  projectError,
  selectRelative,
  selectedBoard,
  selectedElement,
  selectedNote,
  setZoom,
  zoomToFit,
  zoomToSelection
} from '@/app/forevector/canvas/state'
import { fvMessages } from '@/app/forevector/messages'
import AppContextMenuRoot from '@/components/ui/menu/AppContextMenuRoot.vue'
import AppContextMenuTrigger from '@/components/ui/menu/AppContextMenuTrigger.vue'
import { useMenuUI } from '@/components/ui/menu/menu'

const t = fvMessages.canvas
const menuCls = useMenuUI({ content: 'min-w-52' })

// What the menu was opened on, fixed when it opens so it doesn't change under the pointer.
const subject = shallowRef<'element' | 'board' | 'note' | 'canvas'>('canvas')
const pasteReady = shallowRef(false)
const hidden = shallowRef(false)
const component = shallowRef(false)
function opened(open: boolean) {
  if (!open) return
  if (selectedElement.value) subject.value = 'element'
  else if (selectedBoard.value) subject.value = 'board'
  else if (selectedNote.value) subject.value = 'note'
  else subject.value = 'canvas'
  pasteReady.value = canPaste()
  hidden.value = selectedElement.value ? isHidden(selectedElement.value) : false
  component.value = componentName(selectedElement.value) !== ''
}

const MOD = navigator.platform.includes('Mac') ? '⌘' : 'Ctrl+'
const ALT = navigator.platform.includes('Mac') ? '⌥' : 'Alt+'
const SHIFT = navigator.platform.includes('Mac') ? '⇧' : 'Shift+'

async function copyAs(kind: 'SVG' | 'PNG' | 'HTML' | 'CSS') {
  const board = selectedBoard.value
  if (!board) return
  projectError.value = null
  try {
    await copySubjectAs({ board, element: selectedElement.value }, kind)
  } catch (error) {
    projectError.value = `Copy failed: ${errorMessage(error)}`
  }
}

const onElement = computed(() => subject.value === 'element')
const selectedSpec = computed(() => {
  const id = selectedNote.value
  return id ? (project.value?.manifest.notes[id] ?? null) : null
})
const noteIsTitle = computed(() => (selectedSpec.value ? isTitle(selectedSpec.value) : false))
/** A title and a sticky note turn into each other; a section or a slice stays what it is. */
const noteTurns = computed(() => !!selectedSpec.value && !isRegion(selectedSpec.value))
// Artboards and elements copy, duplicate and export; a note can only be deleted.
const onSomething = computed(() => subject.value === 'element' || subject.value === 'board')
</script>

<template>
  <AppContextMenuRoot :modal="false" @update:open="opened">
    <AppContextMenuTrigger as-child>
      <slot />
    </AppContextMenuTrigger>
    <ContextMenuPortal>
      <ContextMenuContent :class="menuCls.content" :side-offset="2" align="start">
        <template v-if="onSomething">
          <ContextMenuItem :class="menuCls.item" @select="copySelection">
            Copy <span class="ms-auto ps-6 text-white/45">{{ MOD }}C</span>
          </ContextMenuItem>
        </template>
        <ContextMenuItem :class="menuCls.item" :disabled="!pasteReady" @select="paste">
          {{ onElement ? 'Paste after' : 'Paste' }}
          <span class="ms-auto ps-6 text-white/45">{{ MOD }}V</span>
        </ContextMenuItem>
        <template v-if="onSomething">
          <ContextMenuItem :class="menuCls.item" @select="duplicateSelection">
            Duplicate <span class="ms-auto ps-6 text-white/45">{{ MOD }}D</span>
          </ContextMenuItem>
          <ContextMenuItem :class="menuCls.item" @select="deleteSelected">
            Delete <span class="ms-auto ps-6 text-white/45">⌫</span>
          </ContextMenuItem>
        </template>

        <template v-if="subject === 'note'">
          <ContextMenuItem v-if="noteTurns" :class="menuCls.item" @select="turnNote">
            {{ noteIsTitle ? 'Turn into sticky note' : 'Turn into title' }}
          </ContextMenuItem>
          <ContextMenuItem :class="menuCls.item" @select="deleteSelected">
            Delete <span class="ms-auto ps-6 text-white/45">⌫</span>
          </ContextMenuItem>
        </template>

        <template v-if="onElement">
          <ContextMenuSeparator :class="menuCls.separator" />
          <ContextMenuItem :class="menuCls.item" @select="reorderSelection('front')">
            Bring to front <span class="ms-auto ps-6 text-white/45">{{ ALT }}{{ MOD }}]</span>
          </ContextMenuItem>
          <ContextMenuItem :class="menuCls.item" @select="reorderSelection('forward')">
            Bring forward <span class="ms-auto ps-6 text-white/45">{{ MOD }}]</span>
          </ContextMenuItem>
          <ContextMenuItem :class="menuCls.item" @select="reorderSelection('backward')">
            Send backward <span class="ms-auto ps-6 text-white/45">{{ MOD }}[</span>
          </ContextMenuItem>
          <ContextMenuItem :class="menuCls.item" @select="reorderSelection('back')">
            Send to back <span class="ms-auto ps-6 text-white/45">{{ ALT }}{{ MOD }}[</span>
          </ContextMenuItem>
          <ContextMenuSeparator :class="menuCls.separator" />
          <ContextMenuItem :class="menuCls.item" @select="frameSelection">
            Frame selection <span class="ms-auto ps-6 text-white/45">{{ ALT }}{{ MOD }}G</span>
          </ContextMenuItem>
          <ContextMenuItem v-if="!component" :class="menuCls.item" @select="createComponent">
            Create component <span class="ms-auto ps-6 text-white/45">{{ ALT }}{{ MOD }}K</span>
          </ContextMenuItem>
          <template v-else>
            <ContextMenuItem :class="menuCls.item" @select="addVariant"
              >Add variant</ContextMenuItem
            >
            <ContextMenuItem :class="menuCls.item" @select="removeComponent">
              Remove component
            </ContextMenuItem>
          </template>
          <ContextMenuItem :class="menuCls.item" @select="selectRelative('parent')">
            Select parent <span class="ms-auto ps-6 text-white/45">{{ SHIFT }}↵</span>
          </ContextMenuItem>
          <ContextMenuItem :class="menuCls.item" @select="toggleHidden">
            {{ hidden ? 'Show' : 'Hide' }}
            <span class="ms-auto ps-6 text-white/45">{{ SHIFT }}{{ MOD }}H</span>
          </ContextMenuItem>
        </template>

        <ContextMenuSeparator :class="menuCls.separator" />
        <template v-if="onSomething">
          <ContextMenuSub>
            <ContextMenuSubTrigger
              :class="[
                menuCls.subTrigger,
                'data-[highlighted]:bg-hover data-[state=open]:bg-hover'
              ]"
            >
              {{ t.copyAs }}
              <icon-lucide-chevron-right data-direction="reading" class="ms-auto size-3" />
            </ContextMenuSubTrigger>
            <ContextMenuPortal>
              <ContextMenuSubContent :class="menuCls.content" :side-offset="4">
                <ContextMenuItem :class="menuCls.item" @select="copyAs('PNG')">
                  Copy as PNG
                </ContextMenuItem>
                <ContextMenuItem :class="menuCls.item" @select="copyAs('SVG')">
                  Copy as SVG
                </ContextMenuItem>
                <ContextMenuItem :class="menuCls.item" @select="copyAs('HTML')">
                  Copy as HTML
                </ContextMenuItem>
                <ContextMenuItem v-if="onElement" :class="menuCls.item" @select="copyAs('CSS')">
                  Copy as CSS
                </ContextMenuItem>
              </ContextMenuSubContent>
            </ContextMenuPortal>
          </ContextMenuSub>
          <ContextMenuItem :class="menuCls.item" @select="zoomToSelection">
            Zoom to selection <span class="ms-auto ps-6 text-white/45">{{ SHIFT }}2</span>
          </ContextMenuItem>
        </template>
        <template v-else>
          <ContextMenuItem :class="menuCls.item" @select="zoomToFit">
            Zoom to fit <span class="ms-auto ps-6 text-white/45">{{ SHIFT }}1</span>
          </ContextMenuItem>
          <ContextMenuItem :class="menuCls.item" @select="setZoom(1)">
            Zoom to 100% <span class="ms-auto ps-6 text-white/45">{{ SHIFT }}0</span>
          </ContextMenuItem>
        </template>
      </ContextMenuContent>
    </ContextMenuPortal>
  </AppContextMenuRoot>
</template>
