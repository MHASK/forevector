<script setup lang="ts">
/**
 * The file's header at the top of the left pane, as the canvas's (CanvasFileHeader): the name,
 * whose chevron opens the file's menu and which renames on double click, the button that hides
 * the panels, and under it where the file lives and whether it is saved, in plain text. The rail
 * has no main menu, so the name's menu carries the app's other menus as submenus, and the
 * document's own settings Figma keeps under File: its color profile and compression, and the
 * statuses its layers take.
 */
import { templateRef } from '@vueuse/core'
import { basename, dirname } from 'pathe'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from 'reka-ui'
import { computed, shallowRef, watch } from 'vue'
import IconChevronRight from '~icons/lucide/chevron-right'

import type { ColorProfile } from '@open-pencil/scene-graph'
import type { FigCompression } from '@open-pencil/scene-graph/fig-compression'
import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useCloudDocumentStatus } from '@/app/cloud/documents/status'
import { useEditorStore } from '@/app/editor/active-store'
import { openStatusesDialog } from '@/app/editor/statuses/dialog'
import { fvMessages as t } from '@/app/forevector/messages'
import { useAppMenu } from '@/app/shell/menu/app-menu'
import { useDocumentNameRename } from '@/app/shell/menu/document-name'
import { runMenuAction } from '@/app/shell/menu/entry'
import { appMenuShortcutLabel } from '@/app/shell/menu/shortcut'
import { CloudDocumentStatusHost } from '@/components/cloud/integration'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'

import FileColorProfileDialog from './design/FileColorProfileDialog.vue'
import MainMenuEntries from './MainMenuEntries.vue'

const store = useEditorStore()
const panels = useMessages('panels')
const statusMessages = useMessages('statuses')
const { rename, editingName, startRename, commitRename } = useDocumentNameRename(store)
const nameInput = templateRef<HTMLInputElement>('nameInput')
watch(nameInput, (input) => {
  if (input) void rename.focusInput(input)
})

const { topMenus } = useAppMenu()
/** The File menu's items, then the other menus (Edit, View, Object, …) as submenus. */
const fileMenu = computed(() => topMenus.value[0]?.items ?? [])
const otherMenus = computed(() => topMenus.value.slice(1))
const menuCls = useMenuUI({ content: 'min-w-56' })
const subCls = useMenuUI({ content: 'min-w-48' })
const checkCls = useMenuUI({ item: 'ps-1 gap-1' })

/**
 * A chosen command runs once the menu has closed and given focus back, as a native menu's does;
 * run sooner, a dialog it opens would take that returning focus as focus outside and close.
 */
const chosen = shallowRef<(() => void) | null>(null)
function choose(entry: MenuEntry) {
  chosen.value = () => runMenuAction(entry)
}
function runChosen() {
  const run = chosen.value
  chosen.value = null
  run?.()
}

// The document's settings, which the panel's Document section held before.
const compressionOptions = computed<Array<{ value: FigCompression; label: string }>>(() => [
  { value: 'fast', label: panels.value.compressionFast },
  { value: 'smaller', label: panels.value.compressionSmaller },
  { value: 'smallest', label: panels.value.compressionSmallest }
])
const compression = useSceneComputed(() => store.figCompression())
function setCompression(value: unknown) {
  const option = compressionOptions.value.find((each) => each.value === value)
  if (option) store.setFigCompression(option.value)
}

const profileOptions = computed<Array<{ value: ColorProfile; label: string }>>(() => [
  { value: 'srgb', label: panels.value.colorProfileSRGB },
  { value: 'display-p3', label: panels.value.colorProfileDisplayP3 }
])
/** The profile picked and waiting on Assign or Convert. */
const pendingProfile = shallowRef<ColorProfile | null>(null)
const pendingName = computed(() => {
  const pending = pendingProfile.value
  return pending && (profileOptions.value.find((option) => option.value === pending)?.label ?? null)
})
function pickProfile(value: unknown) {
  const option = profileOptions.value.find((each) => each.value === value)
  if (!option || option.value === store.state.documentColorSpace) return
  chosen.value = () => (pendingProfile.value = option.value)
}
function changeProfile(mode: 'assign' | 'convert') {
  if (pendingProfile.value) store.setDocumentColorSpace(pendingProfile.value, mode)
  pendingProfile.value = null
}

// Where the file lives: its team space, the folder it was saved in, or the drafts.
const cloud = useCloudDocumentStatus(() => store.getStorageBinding())
const location = computed(() => {
  void store.state.documentName
  const team = cloud.location.value
  if (team) return team.workspace ?? team.host
  const path = store.getDocumentFilePath()
  return path ? basename(dirname(path)) : t.drafts
})
const saveLabel = computed(() => {
  const labels = t.design.save
  switch (cloud.state.value) {
    case 'uploading':
      return labels.saving
    case 'pending':
      return labels.unsaved
    case 'offline':
      return labels.offline
    case 'conflict':
      return labels.conflict
    case 'error':
      return labels.failed
    case 'trashed':
      return labels.trashed
    case 'synced':
      return labels.saved
    default:
      return store.hasUnsavedChanges() ? labels.unsaved : labels.saved
  }
})
</script>

<template>
  <header data-test-id="fv-file-header" class="shrink-0 border-b border-border px-2 pt-3 pb-2.5">
    <div class="flex h-6 min-w-0 items-center gap-1">
      <input
        v-if="editingName"
        ref="nameInput"
        data-test-id="app-document-name-input"
        class="min-w-0 flex-1 rounded-[0.3125rem] border border-panel-focus bg-input px-1.5 py-0.5 text-[0.8125rem] font-semibold text-surface outline-none"
        :value="store.state.documentName"
        @blur="commitRename($event)"
        @keydown="rename.onKeydown"
      />
      <AppDropdownMenuRoot v-else>
        <DropdownMenuTrigger
          data-test-id="app-document-name"
          class="flex min-w-0 cursor-default items-center gap-1 rounded-[0.3125rem] px-1.5 py-0.5 text-[0.8125rem] leading-5 font-semibold text-surface outline-none hover:bg-hover data-[state=open]:bg-hover"
          @dblclick="startRename"
        >
          <span class="truncate">{{ store.state.documentName }}</span>
          <icon-lucide-chevron-down class="size-3 shrink-0 text-muted" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent
            align="start"
            :side-offset="4"
            :class="menuCls.content"
            @close-auto-focus="runChosen"
          >
            <MenuScrollArea>
              <MainMenuEntries :entries="fileMenu" @choose="choose" />
              <DropdownMenuSeparator :class="menuCls.separator" />
              <DropdownMenuSub>
                <DropdownMenuSubTrigger
                  data-test-id="fv-file-color-profile"
                  :class="menuCls.subTrigger"
                >
                  <span class="flex-1">{{ panels.colorProfile }}</span>
                  <IconChevronRight data-direction="reading" class="size-3 text-surface" />
                </DropdownMenuSubTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuSubContent
                    :side-offset="4"
                    :align-offset="-8"
                    :class="subCls.content"
                  >
                    <DropdownMenuRadioGroup
                      :model-value="store.state.documentColorSpace"
                      @update:model-value="pickProfile"
                    >
                      <DropdownMenuRadioItem
                        v-for="option in profileOptions"
                        :key="option.value"
                        :value="option.value"
                        :class="checkCls.item"
                      >
                        <span class="flex size-4 shrink-0 items-center justify-center">
                          <DropdownMenuItemIndicator class="flex text-surface">
                            <icon-lucide-check class="size-3.5" />
                          </DropdownMenuItemIndicator>
                        </span>
                        <span class="ms-1 flex-1">{{ option.label }}</span>
                      </DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuPortal>
              </DropdownMenuSub>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger
                  data-test-id="fv-file-compression"
                  :class="menuCls.subTrigger"
                >
                  <span class="flex-1">{{ panels.compression }}</span>
                  <IconChevronRight data-direction="reading" class="size-3 text-surface" />
                </DropdownMenuSubTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuSubContent
                    :side-offset="4"
                    :align-offset="-8"
                    :class="subCls.content"
                  >
                    <DropdownMenuRadioGroup
                      :model-value="compression"
                      @update:model-value="setCompression"
                    >
                      <DropdownMenuRadioItem
                        v-for="option in compressionOptions"
                        :key="option.value"
                        :value="option.value"
                        :class="checkCls.item"
                      >
                        <span class="flex size-4 shrink-0 items-center justify-center">
                          <DropdownMenuItemIndicator class="flex text-surface">
                            <icon-lucide-check class="size-3.5" />
                          </DropdownMenuItemIndicator>
                        </span>
                        <span class="ms-1 flex-1">{{ option.label }}</span>
                      </DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuPortal>
              </DropdownMenuSub>
              <DropdownMenuItem
                data-test-id="fv-file-statuses"
                :class="menuCls.item"
                @select="chosen = () => openStatusesDialog(store)"
              >
                <span class="flex-1">{{ statusMessages.editStatuses }}</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator :class="menuCls.separator" />
              <DropdownMenuSub v-for="group in otherMenus" :key="group.label">
                <DropdownMenuSubTrigger :class="menuCls.subTrigger">
                  <span class="flex-1">{{ group.label }}</span>
                  <IconChevronRight data-direction="reading" class="size-3 text-surface" />
                </DropdownMenuSubTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuSubContent
                    :side-offset="4"
                    :align-offset="-8"
                    :class="subCls.content"
                  >
                    <MenuScrollArea>
                      <MainMenuEntries :entries="group.items" @choose="choose" />
                    </MenuScrollArea>
                  </DropdownMenuSubContent>
                </DropdownMenuPortal>
              </DropdownMenuSub>
            </MenuScrollArea>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </AppDropdownMenuRoot>
      <div class="flex-1" />
      <CloudDocumentStatusHost />
      <IconButton
        :label="`${t.hideUI} (${appMenuShortcutLabel('toggle-ui')})`"
        data-test-id="app-toggle-ui"
        @click="store.state.showUI = !store.state.showUI"
      >
        <icon-lucide-panel-left data-direction="reading" class="size-4" />
      </IconButton>
    </div>
    <div
      data-test-id="fv-file-location"
      class="flex h-5 min-w-0 items-center gap-1.5 px-1.5 text-2xs text-muted"
    >
      <span class="truncate">{{ location }}</span>
      <span class="shrink-0">{{ saveLabel }}</span>
    </div>
    <FileColorProfileDialog
      :profile-name="pendingName"
      @choose="changeProfile"
      @cancel="pendingProfile = null"
    />
  </header>
</template>
