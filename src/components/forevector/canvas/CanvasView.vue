<script setup lang="ts">
import { useEventListener, useWindowSize } from '@vueuse/core'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  shallowRef,
  useTemplateRef,
  watch
} from 'vue'
import { useRoute } from 'vue-router'

import { startCanvasCloud } from '@/app/cloud/integration'
/**
 * Forevector's artboard canvas: a project of HTML artboards on one canvas, laid out like Claude's
 * design canvas and Figma UI3: a nav rail that switches the left pane between the file (its
 * header, pages and layers) and the agent chat, a toolbar for the view, the canvas with its tools,
 * and the Properties / Code / Tweaks panel.
 */
import {
  busy,
  canOpenFolders,
  newCanvas,
  openFolder,
  runProjectTask
} from '@/app/forevector/canvas/actions'
import { useBrandSync } from '@/app/forevector/canvas/brand/store'
import { useBrandFindings, useLayerSync } from '@/app/forevector/canvas/brand/system'
import { useTokenSync } from '@/app/forevector/canvas/brand/token/store'
import { systemPage } from '@/app/forevector/canvas/brand/workspace'
import { openCloudCanvasFromQuery, viewOnly } from '@/app/forevector/canvas/cloud'
import { useDiskWatch } from '@/app/forevector/canvas/disk'
import { takeBridgeToken } from '@/app/forevector/canvas/files'
import { handleCanvasKey, handleCanvasKeyUp } from '@/app/forevector/canvas/keys'
import {
  CANVAS_MIN_WIDTH,
  CHAT_COLUMN,
  chatOpen,
  LAYERS_COLUMN,
  leftOpen,
  leftView,
  pickLeftView,
  RAIL_WIDTH,
  showChat,
  toggleChat
} from '@/app/forevector/canvas/layout'
import { joinLive, stopLive } from '@/app/forevector/canvas/live'
import { addBoard, addPage, openURLProject } from '@/app/forevector/canvas/project'
import { sampleProject } from '@/app/forevector/canvas/sample'
import {
  camera,
  currentPage,
  editManifest,
  focusFit,
  focusedBoard,
  markManifestChanged,
  openProject,
  pageBoards,
  pageId,
  pages,
  panelOpen,
  project,
  projectError,
  select,
  selectedBoard,
  setZoom,
  spacePanning,
  toWorld,
  viewMode,
  viewportSize,
  zoomToFit,
  zoomToSelection,
  tool
} from '@/app/forevector/canvas/state'
import { canvasAskFront, canvasInFront, projectKey } from '@/app/forevector/canvas/tabs'
import { fvMessages } from '@/app/forevector/messages'
import AppToaster from '@/components/shell/AppToaster.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'

import AgentAsks from '../asks/AgentAsks.vue'
import CanvasAgentColumn from './CanvasAgentColumn.vue'
import CanvasFileHeader from './CanvasFileHeader.vue'
import CanvasLayersPanel from './CanvasLayersPanel.vue'
import CanvasPanel from './CanvasPanel.vue'
import CanvasRail from './CanvasRail.vue'
import CanvasShare from './CanvasShare.vue'
import CanvasToolbar from './CanvasToolbar.vue'
import CanvasViewport from './CanvasViewport.vue'
import ChecksNav from './checks/ChecksNav.vue'
import ChecksView from './checks/ChecksView.vue'
import PanelPopover from './fields/PanelPopover.vue'
import SettingsNav from './settings/SettingsNav.vue'
import SettingsView from './settings/SettingsView.vue'
import SystemNav from './system/SystemNav.vue'
import SystemWorkspace from './system/SystemWorkspace.vue'

const route = useRoute()
/** Shown in a desktop tab rather than as the `/canvas` page. */
const { inTab = false } = defineProps<{ inTab?: boolean }>()
useDiskWatch()
useBrandSync()
useTokenSync()
useLayerSync()
/** The design system, Brand in the rail, which takes the left pane and covers the canvas. */
const systemShown = computed(() => leftOpen.value && leftView.value === 'brand')
const checksShown = computed(() => leftOpen.value && leftView.value === 'checks')
const settingsShown = computed(() => leftOpen.value && leftView.value === 'settings')
// Checks run where they are read: the Checks view, and the Components page's issue strip.
useBrandFindings(
  computed(() => checksShown.value || (systemShown.value && systemPage.value === 'components'))
)

const supportsFolders = canOpenFolders

// Someone who may only view the canvas holds the Move tool.
watch(viewOnly, (only) => {
  if (only) tool.value = 'SELECT'
})

/** What stops the team server's live-room settings, which this page starts outside the editor. */
let stopCloud: (() => void) | null = null
onMounted(async () => {
  // In a desktop tab, the tab says what to open (`app/forevector/canvas/tabs`), not the address,
  // and the editor around it already has the team server's settings.
  if (inTab) return
  stopCloud = startCanvasCloud()
  if (await openCloudCanvasFromQuery(route.query)) return
  const src = typeof route.query.src === 'string' ? route.query.src : null
  const room = typeof route.query.room === 'string' ? route.query.room : null
  if (room) joinLive(room)
  else if (src) {
    takeBridgeToken(src)
    void runProjectTask(async () => openProject(await openURLProject(src)))
  } else if (route.query.sample !== undefined) openProject(sampleProject())
})
onBeforeUnmount(() => {
  if (inTab) return
  stopLive()
  stopCloud?.()
})

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  // A key the capture listener below already took (⌘.) is not the canvas's to handle again; nor
  // is one pressed while another tab is in front.
  if (!project.value || event.defaultPrevented || !canvasInFront.value) return
  if (handleCanvasKey(event)) event.preventDefault()
})
useEventListener(window, 'keyup', (event: KeyboardEvent) => {
  if (canvasInFront.value) handleCanvasKeyUp(event)
})
useEventListener(window, 'blur', () => (spacePanning.value = false))

const pageMenu = shallowRef(false)
const pageButton = useTemplateRef<HTMLElement>('pageButton')
const zoomMenu = shallowRef(false)
const zoomButton = useTemplateRef<HTMLElement>('zoomButton')

const zoomLabel = computed(() => `${Math.round(camera.value.zoom * 100)}%`)

function newPage() {
  let id = ''
  editManifest((current) => (id = addPage(current).id))
  pageId.value = id
  pageMenu.value = false
}

/** Figma's pages and file name live in the File pane; with it away the toolbar carries them. */
const filePaneShown = computed(() => leftOpen.value && leftView.value === 'file')

function addArtboardAtCenter() {
  const current = project.value
  if (!current) return
  const { width, height } = viewportSize.value
  const center = toWorld(width / 2, height / 2)
  const name = addBoard(current, {
    x: Math.round(center.x - 195),
    y: Math.round(center.y - 422),
    w: 390,
    h: 844,
    title: `Artboard ${Object.keys(current.manifest.boards).length + 1}`
  })
  if (current.manifest.pages?.length) currentPage.value?.boards.push(name)
  markManifestChanged()
  select(name)
}

function setView(mode: 'canvas' | 'focused') {
  if (mode === 'focused') {
    focusedBoard.value =
      selectedBoard.value && pageBoards.value.includes(selectedBoard.value)
        ? selectedBoard.value
        : (pageBoards.value[0] ?? null)
  }
  viewMode.value = mode
  if (mode === 'canvas')
    void nextTick(() => (selectedBoard.value ? zoomToSelection() : zoomToFit()))
}

function play() {
  setView('focused')
  void document.documentElement.requestFullscreen?.().catch(() => undefined)
}

/** The right panel's width (15.0625rem, Figma UI3's), which the columns leave room for. */
const PANEL_WIDTH = 241
const { width: windowWidth } = useWindowSize()
/** How wide a column may get with the others as they are, leaving the canvas its minimum. */
function roomFor(limits: { min: number; max: number }, others: number): number {
  return Math.max(limits.min, Math.min(limits.max, windowWidth.value - CANVAS_MIN_WIDTH - others))
}
const panelShown = computed(() => panelOpen.value && viewMode.value === 'canvas')
/** The left pane shows one view at a time, so each may take the room the canvas can spare. */
const others = computed(() => RAIL_WIDTH + (panelShown.value ? PANEL_WIDTH : 0))
const chatMax = computed(() => roomFor(CHAT_COLUMN, others.value))
const layersMax = computed(() => roomFor(LAYERS_COLUMN, others.value))

/** ⌘. swaps the left pane to the chat and back, as Claude's ⌘. shows and hides its side panel;
 * caught first so a focused field does not keep it. */
useEventListener(
  window,
  'keydown',
  (event: KeyboardEvent) => {
    if (!project.value || !(event.metaKey || event.ctrlKey) || event.key !== '.') return
    event.preventDefault()
    event.stopPropagation()
    toggleChat()
  },
  { capture: true }
)

const agentColumn = useTemplateRef<{ focus: () => void }>('agentColumn')
async function askAgent() {
  showChat()
  await nextTick()
  agentColumn.value?.focus()
}

const focusedIndex = computed(() => pageBoards.value.indexOf(focusedBoard.value ?? ''))
function stepFocused(by: number) {
  const boards = pageBoards.value
  if (boards.length === 0) return
  focusedBoard.value = boards[(focusedIndex.value + by + boards.length) % boards.length] ?? null
}

const ZOOM_ACTIONS = [
  { label: 'Zoom in', keys: '⌘+', run: () => setZoom(camera.value.zoom * 2) },
  { label: 'Zoom out', keys: '⌘−', run: () => setZoom(camera.value.zoom / 2) },
  { label: 'Zoom to fit', keys: '⇧1', run: zoomToFit },
  { label: 'Zoom to selection', keys: '⇧2', run: zoomToSelection },
  { label: 'Zoom to 100%', keys: '⇧0', run: () => setZoom(1) }
]
</script>

<template>
  <div
    class="fv-canvas-ui flex w-full bg-[#181818] text-[0.8125rem] text-white/90"
    :class="inTab ? 'min-h-0' : 'h-dvh'"
  >
    <template v-if="project">
      <CanvasRail />
      <CanvasAgentColumn v-if="chatOpen" ref="agentColumn" :max-width="chatMax" />
      <SystemNav v-else-if="systemShown" :max-width="layersMax" />
      <ChecksNav v-else-if="checksShown" :max-width="layersMax" />
      <SettingsNav v-else-if="settingsShown" :max-width="layersMax" />
      <CanvasLayersPanel v-else-if="leftOpen" :max-width="layersMax" />
    </template>
    <div class="relative flex min-w-0 flex-1 flex-col">
      <SystemWorkspace v-if="project && systemShown" />
      <ChecksView v-else-if="project && checksShown" />
      <SettingsView v-else-if="project && settingsShown" />
      <div
        v-if="project"
        class="flex h-[2.5625rem] shrink-0 items-center gap-1 border-b border-white/[0.06] bg-[#191919] px-2"
      >
        <template v-if="!filePaneShown">
          <IconButton :label="fvMessages.canvas.showPanel" @click="pickLeftView('file')">
            <icon-lucide-panel-left data-direction="reading" class="size-4" />
          </IconButton>
          <CanvasFileHeader compact />
        </template>
        <button
          v-if="!filePaneShown"
          ref="pageButton"
          type="button"
          class="flex h-7 items-center gap-1 rounded-[0.5rem] px-2 text-[0.8125rem] hover:bg-white/10"
          @click="pageMenu = !pageMenu"
        >
          {{ currentPage?.title ?? 'Page 1' }}
          <icon-lucide-chevron-down class="size-3.5 text-white/60" />
        </button>
        <PanelPopover v-model:open="pageMenu" :anchor="pageButton" :width="190">
          <ul class="px-1 text-[0.78125rem]">
            <li v-for="page in pages" :key="page.id">
              <button
                type="button"
                class="flex h-7 w-full items-center rounded-[0.3125rem] px-2 text-start hover:bg-white/10"
                @click="((pageId = page.id), (pageMenu = false))"
              >
                {{ page.title }}
                <icon-lucide-check
                  v-if="page.id === currentPage?.id"
                  class="ms-auto size-3.5 text-[#3b82f6]"
                />
              </button>
            </li>
            <li class="my-1 border-t border-white/10" />
            <li>
              <button
                type="button"
                class="h-7 w-full rounded-[0.3125rem] px-2 text-start hover:bg-white/10"
                @click="newPage"
              >
                New page
              </button>
            </li>
          </ul>
        </PanelPopover>
        <div
          class="flex h-7 items-center rounded-[0.5rem] bg-white/[0.06] p-0.5"
          role="radiogroup"
          aria-label="View"
        >
          <Tip :label="fvMessages.canvas.viewCanvas">
            <button
              type="button"
              role="radio"
              :aria-checked="viewMode === 'canvas'"
              aria-label="Canvas"
              class="grid h-6 w-7 place-items-center rounded-[0.375rem] text-white/70"
              :class="viewMode === 'canvas' && 'bg-white/15 text-white'"
              @click="setView('canvas')"
            >
              <icon-lucide-layout-grid class="size-3.5" />
            </button>
          </Tip>
          <Tip :label="fvMessages.canvas.viewFocused">
            <button
              type="button"
              role="radio"
              :aria-checked="viewMode === 'focused'"
              aria-label="One artboard"
              class="grid h-6 w-7 place-items-center rounded-[0.375rem] text-white/70"
              :class="viewMode === 'focused' && 'bg-white/15 text-white'"
              @click="setView('focused')"
            >
              <icon-lucide-square class="size-3.5" />
            </button>
          </Tip>
        </div>
        <CanvasShare />
        <Tip :label="fvMessages.canvas.play">
          <button
            type="button"
            class="grid size-7 place-items-center rounded-[0.5rem] text-white/75 hover:bg-white/10"
            aria-label="Play"
            @click="play"
          >
            <icon-lucide-play class="size-4" />
          </button>
        </Tip>
        <Tip :label="fvMessages.canvas.properties">
          <button
            type="button"
            class="grid size-7 place-items-center rounded-[0.5rem] text-white/75 hover:bg-white/10"
            :class="panelOpen && 'bg-white/10 text-white'"
            aria-label="Properties"
            :aria-pressed="panelOpen"
            @click="panelOpen = !panelOpen"
          >
            <icon-lucide-sliders-horizontal class="size-4" />
          </button>
        </Tip>
      </div>

      <div class="flex min-h-0 flex-1">
        <div v-if="project" class="relative min-w-0 flex-1">
          <!-- A new project (another tab's) starts its artboards afresh. -->
          <CanvasViewport :key="projectKey(project)" />

          <div
            v-if="pageBoards.length === 0"
            class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2"
          >
            <p class="text-[0.875rem] text-white/80">
              {{ pages.length > 1 ? 'This page' : 'This canvas' }} has no artboards yet.
            </p>
            <p class="text-[0.8125rem] text-white/45">Add one, or ask your agent to add some.</p>
            <button
              type="button"
              class="pointer-events-auto mt-2 h-8 rounded-[0.5rem] bg-white/90 px-3 text-[0.8125rem] font-medium text-[#191919] hover:bg-white"
              @click="addArtboardAtCenter"
            >
              Add an artboard
            </button>
          </div>

          <div
            v-if="viewMode === 'focused'"
            class="absolute top-3 inset-e-3 flex items-center gap-1.5"
          >
            <div
              class="flex h-8 items-center rounded-[0.5rem] border border-white/10 bg-[#202020] p-0.5"
            >
              <button
                type="button"
                class="h-7 rounded-[0.375rem] px-2 text-[0.78125rem] text-white/70"
                :class="focusFit === 'fill' && 'bg-white/15 text-white'"
                @click="focusFit = 'fill'"
              >
                Fill
              </button>
              <button
                type="button"
                class="h-7 rounded-[0.375rem] px-2 text-[0.78125rem] text-white/70"
                :class="focusFit === 'fit' && 'bg-white/15 text-white'"
                @click="focusFit = 'fit'"
              >
                Fit
              </button>
            </div>
            <span
              class="flex h-8 items-center rounded-[0.5rem] border border-white/10 bg-[#202020] px-2.5 text-[0.78125rem] text-white/80"
            >
              {{ zoomLabel }}
            </span>
          </div>
          <div
            v-if="viewMode === 'focused' && pageBoards.length > 1"
            class="absolute bottom-3 inset-s-3 flex h-8 items-center gap-1 rounded-[0.5rem] border border-white/10 bg-[#202020] px-1 text-[0.78125rem] text-white/70"
          >
            <button
              type="button"
              class="grid size-6 place-items-center rounded-[0.375rem] hover:bg-white/10"
              aria-label="Previous artboard"
              @click="stepFocused(-1)"
            >
              <icon-lucide-chevron-down data-direction="reading" class="size-3.5 rotate-90" />
            </button>
            <span class="px-1">{{ focusedIndex + 1 }} / {{ pageBoards.length }}</span>
            <button
              type="button"
              class="grid size-6 place-items-center rounded-[0.375rem] hover:bg-white/10"
              aria-label="Next artboard"
              @click="stepFocused(1)"
            >
              <icon-lucide-chevron-down data-direction="reading" class="size-3.5 -rotate-90" />
            </button>
          </div>

          <CanvasToolbar @ask="askAgent" />
          <AppToaster />

          <button
            v-if="viewMode === 'canvas'"
            ref="zoomButton"
            type="button"
            class="absolute inset-e-3 bottom-3 flex h-10 items-center gap-1 rounded-[0.625rem] border border-white/10 bg-[#202020] px-3 text-[0.78125rem] text-white/85 hover:bg-[#262626]"
            @click="zoomMenu = !zoomMenu"
          >
            {{ zoomLabel }}<icon-lucide-chevron-down class="size-3 text-white/55" />
          </button>
          <PanelPopover v-model:open="zoomMenu" :anchor="zoomButton" :width="200" place="above">
            <ul class="px-1 text-[0.78125rem]">
              <li v-for="action in ZOOM_ACTIONS" :key="action.label">
                <button
                  type="button"
                  class="flex h-7 w-full items-center rounded-[0.3125rem] px-2 text-start hover:bg-white/10"
                  @click="((zoomMenu = false), action.run())"
                >
                  {{ action.label }}<span class="ms-auto text-white/45">{{ action.keys }}</span>
                </button>
              </li>
            </ul>
          </PanelPopover>
        </div>

        <div v-else class="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <icon-lucide-frame class="size-8 text-[#7b66f0]" />
          <h1 class="text-[1.125rem] font-medium text-white">Artboard canvas</h1>
          <p class="max-w-md text-[0.8125rem] leading-5 text-white/55">
            HTML artboards on one canvas: a folder with canvas.json and one .dc.html file per
            artboard. Open a project folder: edits save to its files, and changes your coding agent
            makes there show up here.
          </p>
          <div class="mt-2 flex gap-2">
            <button
              v-if="supportsFolders"
              type="button"
              class="h-8 rounded-[0.5rem] bg-white/90 px-3 text-[0.8125rem] font-medium text-[#191919] hover:bg-white disabled:opacity-50"
              :disabled="busy"
              @click="openFolder"
            >
              Open folder…
            </button>
            <button
              type="button"
              class="h-8 rounded-[0.5rem] bg-white/10 px-3 text-[0.8125rem] text-white/90 hover:bg-white/15"
              @click="newCanvas"
            >
              New canvas
            </button>
            <button
              type="button"
              class="h-8 rounded-[0.5rem] bg-white/10 px-3 text-[0.8125rem] text-white/90 hover:bg-white/15"
              @click="openProject(sampleProject())"
            >
              Try a sample
            </button>
          </div>
          <p v-if="projectError" class="text-[0.78125rem] text-[#f87171]">{{ projectError }}</p>
          <!-- With no project there is no rail or chat yet: agents' questions wait here, set as
               the chat sets them rather than balanced as the centered text around them. -->
          <AgentAsks
            place="canvas"
            :front="canvasAskFront"
            class="mt-2 w-full max-w-md text-start **:text-pretty"
          />
        </div>

        <CanvasPanel v-if="project && panelShown" />
      </div>
      <p
        v-if="project && projectError"
        class="absolute top-24 left-1/2 -translate-x-1/2 rounded-[0.5rem] bg-[#3a1f1f] px-3 py-1.5 text-[0.78125rem] text-[#fca5a5]"
      >
        {{ projectError }}
      </p>
    </div>
  </div>
</template>
