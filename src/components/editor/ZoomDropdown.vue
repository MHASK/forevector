<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'
import { formatShortcut, useEditorCommands } from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { layoutGuidesKeys } from '@/app/forevector/editing/keys'
import { toggleLayoutGuides } from '@/app/forevector/editing/shortcuts'
import { ZOOM_IN_STEP, ZOOM_OUT_STEP, zoomStep } from '@/app/forevector/editing/zoom'
import {
  setCommentsOnCanvas,
  setMinimapShown,
  setDesignIssuesOnCanvas,
  setSnappingPreference
} from '@/app/settings/preferences/apply'
import { appPreferences } from '@/app/settings/preferences/store'
import { appMenuShortcutLabel } from '@/app/shell/menu/shortcut'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import AppShortcutText from '@/components/ui/menu/AppShortcutText.vue'
import { menuItem, useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'

/** A split view's header passes its pane, which opening the menu makes active, by pointer or key. */
const { paneId } = defineProps<{ paneId?: string }>()

const store = useEditorStore()
const { getCommand } = useEditorCommands()
const menuText = useMessages('menu')
// A deck moves slide by slide from its filmstrip and has no minimap to turn on.
const offersMinimap = computed(() => resolveEditorProfile(store.state).minimap)
// A board has no rulers to show, as FigJam has none.
const offersRulers = computed(() => resolveEditorProfile(store.state).rulers)
const commands = useMessages('commands')
const panels = useMessages('panels')

const open = ref(false)
const editing = ref(false)
const inputRef = ref<HTMLInputElement | null>()
const inputValue = ref('')

const menuCls = useMenuUI({ content: 'min-w-52' })
const itemCls = menuItem({ justify: 'start', class: 'relative pl-7' })

const zoom = computed(
  () => (paneId ? store.getPaneView(paneId)?.zoom : undefined) ?? store.state.zoom
)

function zoomPercent() {
  return Math.round(zoom.value * 100)
}

function startEditing() {
  editing.value = true
  inputValue.value = String(zoomPercent())
  void nextTick(() => inputRef.value?.select())
}

function commitInput() {
  const parsed = Number.parseInt(inputValue.value, 10)
  if (!Number.isNaN(parsed) && parsed > 0) {
    store.zoomToLevel(parsed / 100)
  }
  editing.value = false
}

function cancelInput() {
  editing.value = false
}

function toggleRulers() {
  store.state.showRulers = !store.state.showRulers
  store.requestRepaint()
}

function togglePixelGrid() {
  store.state.showPixelGrid = store.state.showPixelGrid === false
  store.requestRepaint()
}

function toggleRemoteCursors() {
  store.state.showRemoteCursors = !store.state.showRemoteCursors
  store.requestRepaint()
}

function zoomIn() {
  const center = store.viewportScreenCenter()
  zoomStep(store, ZOOM_IN_STEP, center.x, center.y)
}

function zoomOut() {
  const center = store.viewportScreenCenter()
  zoomStep(store, ZOOM_OUT_STEP, center.x, center.y)
}

const ZOOM_PRESETS = [
  { level: 0.5, label: () => commands.value.zoomTo50 },
  {
    level: 1,
    label: () => commands.value.zoomTo100,
    shortcut: appMenuShortcutLabel('view.zoom100')
  },
  { level: 2, label: () => commands.value.zoomTo200 }
]

function isActivePreset(level: number) {
  return Math.abs(store.state.zoom - level) < 0.005
}

watch(open, (v) => {
  if (v && paneId) store.setActivePane(paneId)
  if (!v) editing.value = false
})
</script>

<template>
  <AppDropdownMenuRoot v-model:open="open">
    <DropdownMenuTrigger as-child>
      <!-- Forevector: Aura's menu button, a ghost button with its chevron (`.ui-button`,
      `.ui-button-ghost`; git-workflow.tsx's scope menu): 12px at weight 450, 6 between the value
      and a 16px chevron, the hover lift, in the text colour. In the panel it is small
      (`.ui-control-sm`: 28px, padded 10, radius 6), and the tab row gives it the link colour
      (theme/forevector/properties-tabs.ts); in a split pane's 28px header it is extra small
      (`.ui-control-xs`: 24px, padded 8, radius 4). -->
      <button
        data-test-id="zoom-dropdown-trigger"
        class="flex cursor-pointer items-center gap-1.5 border border-transparent text-xs font-[450] whitespace-nowrap text-surface tabular-nums transition-[background-color,border-color] duration-150 hover:bg-hover data-[state=open]:bg-hover motion-reduce:transition-none"
        :class="paneId ? 'h-6 shrink-0 rounded px-2' : 'ms-auto h-7 rounded-md px-2.5'"
      >
        {{ zoomPercent() }}%
        <icon-lucide-chevron-down class="size-4 shrink-0" aria-hidden="true" />
      </button>
    </DropdownMenuTrigger>

    <DropdownMenuPortal>
      <DropdownMenuContent
        side="bottom"
        :side-offset="4"
        align="end"
        :class="menuCls.content"
        @escape-key-down="cancelInput"
      >
        <MenuScrollArea>
          <!-- Forevector: the zoom level is the measured elevated 24px field, 8 in from the menu
          edges; typing into it takes the 2px focus blue outline. -->
          <div class="px-2 py-1">
            <input
              v-if="editing"
              ref="inputRef"
              v-model="inputValue"
              data-test-id="zoom-input"
              class="h-6 w-full rounded-md border-0 bg-control px-1.5 text-xs text-gray-1 tabular-nums shadow-(--fv-shadow-control) outline-2 outline-ring outline-solid"
              @blur="commitInput"
              @keydown.enter="commitInput"
              @keydown.escape.stop="cancelInput"
            />
            <button
              v-else
              data-test-id="zoom-input-trigger"
              class="h-6 w-full cursor-pointer rounded-md border-0 bg-control px-1.5 text-start text-xs text-gray-1 tabular-nums shadow-(--fv-shadow-control) outline-hidden focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-solid"
              @click="startEditing"
            >
              {{ zoomPercent() }}%
            </button>
          </div>

          <DropdownMenuSeparator :class="menuCls.separator" />

          <!-- Forevector: Zoom in and out keep the selection in the middle while View › Preferences
          › Zoom into selection is on (`forevector/editing/zoom`). -->
          <DropdownMenuItem :class="itemCls" @select="zoomIn">
            <span class="flex-1">{{ menuText.zoomIn }}</span>
            <AppShortcutText>{{ appMenuShortcutLabel('zoom-in') }}</AppShortcutText>
          </DropdownMenuItem>
          <DropdownMenuItem :class="itemCls" @select="zoomOut">
            <span class="flex-1">{{ menuText.zoomOut }}</span>
            <AppShortcutText>{{ appMenuShortcutLabel('zoom-out') }}</AppShortcutText>
          </DropdownMenuItem>
          <DropdownMenuItem :class="itemCls" @select="getCommand('view.zoomFit').run()">
            <span class="flex-1">{{ commands.zoomToFit }}</span>
            <AppShortcutText>{{ appMenuShortcutLabel('view.zoomFit') }}</AppShortcutText>
          </DropdownMenuItem>
          <!-- Forevector: Zoom to selection after Zoom to fit, as the reference's zoom menu has it;
          greyed with nothing selected. -->
          <DropdownMenuItem
            :class="itemCls"
            data-test-id="zoom-menu-selection"
            :disabled="!getCommand('view.zoomSelection').enabled.value"
            @select="getCommand('view.zoomSelection').run()"
          >
            <span class="flex-1">{{ commands.zoomToSelection }}</span>
            <AppShortcutText>{{ appMenuShortcutLabel('view.zoomSelection') }}</AppShortcutText>
          </DropdownMenuItem>
          <DropdownMenuItem
            v-for="preset in ZOOM_PRESETS"
            :key="preset.level"
            :class="itemCls"
            @select="store.zoomToLevel(preset.level)"
          >
            <icon-lucide-check
              v-if="isActivePreset(preset.level)"
              class="absolute inset-s-2 size-3.5"
            />
            <span class="flex-1">{{ preset.label() }}</span>
            <AppShortcutText v-if="preset.shortcut">{{ preset.shortcut }}</AppShortcutText>
          </DropdownMenuItem>

          <DropdownMenuSeparator :class="menuCls.separator" />

          <DropdownMenuItem :class="itemCls" @select.prevent="togglePixelGrid">
            <icon-lucide-check
              v-if="store.state.showPixelGrid !== false"
              class="absolute inset-s-2 size-3.5"
            />
            <span class="flex-1">{{ menuText.pixelGrid }}</span>
            <AppShortcutText>{{ appMenuShortcutLabel('view-pixel-grid') }}</AppShortcutText>
          </DropdownMenuItem>
          <DropdownMenuItem
            :class="itemCls"
            @select.prevent="
              setSnappingPreference('pixelGrid', !store.state.snappingPreferences.pixelGrid)
            "
          >
            <icon-lucide-check
              v-if="store.state.snappingPreferences.pixelGrid"
              class="absolute inset-s-2 size-3.5"
            />
            <span class="flex-1">{{ menuText.snapToPixelGrid }}</span>
            <AppShortcutText>{{ appMenuShortcutLabel('snap-pixel-grid') }}</AppShortcutText>
          </DropdownMenuItem>
          <!-- Forevector: View › Layout guides, as in Figma. -->
          <DropdownMenuItem
            :class="itemCls"
            data-test-id="zoom-menu-layout-guides"
            @select.prevent="toggleLayoutGuides(store)"
          >
            <icon-lucide-check
              v-if="store.state.showLayoutGuides !== false"
              class="absolute inset-s-2 size-3.5"
            />
            <span class="flex-1">{{ menuText.layoutGuides }}</span>
            <AppShortcutText>{{ formatShortcut(layoutGuidesKeys()) }}</AppShortcutText>
          </DropdownMenuItem>
          <DropdownMenuItem v-if="offersRulers" :class="itemCls" @select.prevent="toggleRulers">
            <icon-lucide-check v-if="store.state.showRulers" class="absolute inset-s-2 size-3.5" />
            <span class="flex-1">{{ panels.rulers }}</span>
            <AppShortcutText>{{ appMenuShortcutLabel('view-rulers') }}</AppShortcutText>
          </DropdownMenuItem>
          <DropdownMenuItem
            v-if="offersMinimap"
            :class="itemCls"
            data-test-id="zoom-menu-minimap"
            @select.prevent="setMinimapShown(!appPreferences.navigation.showMinimap)"
          >
            <icon-lucide-check
              v-if="appPreferences.navigation.showMinimap"
              class="absolute inset-s-2 size-3.5"
            />
            <span class="flex-1">{{ menuText.minimap }}</span>
          </DropdownMenuItem>
          <DropdownMenuItem :class="itemCls" @select.prevent="toggleRemoteCursors">
            <icon-lucide-check
              v-if="store.state.showRemoteCursors"
              class="absolute inset-s-2 size-3.5"
            />
            <span class="flex-1">{{ panels.multiplayerCursors }}</span>
            <AppShortcutText>{{
              appMenuShortcutLabel('view-multiplayer-cursors')
            }}</AppShortcutText>
          </DropdownMenuItem>
          <DropdownMenuItem
            :class="itemCls"
            @select.prevent="setDesignIssuesOnCanvas(!appPreferences.designCheck.showOnCanvas)"
          >
            <icon-lucide-check
              v-if="appPreferences.designCheck.showOnCanvas"
              class="absolute inset-s-2 size-3.5"
            />
            <span class="flex-1">{{ menuText.designIssues }}</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            :class="itemCls"
            @select.prevent="setCommentsOnCanvas(!appPreferences.comments.showOnCanvas)"
          >
            <icon-lucide-check
              v-if="appPreferences.comments.showOnCanvas"
              class="absolute inset-s-2 size-3.5"
            />
            <span class="flex-1">{{ menuText.comments }}</span>
            <AppShortcutText>{{ appMenuShortcutLabel('view-comments') }}</AppShortcutText>
          </DropdownMenuItem>
        </MenuScrollArea>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
</template>
