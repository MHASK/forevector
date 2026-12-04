<script setup lang="ts">
/**
 * The file's header at the top of the left pane, as the canvas's (CanvasFileHeader): the name,
 * whose chevron opens the file's menu and which renames on double click, the button that hides
 * the panels, and under it where the file lives and whether it is saved, in plain text. The rail
 * has no main menu, so the name's menu carries the app's other menus as submenus, and the
 * document's own settings Figma keeps under File: its color profile and compression, and the
 * statuses its layers take. Forevector: a new version waiting is one line at its foot, which
 * takes it; the update never opens a window or a toast on its own.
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
import { gitFolderOf, isGitBinding } from '@/app/forevector/git/binding'
import { gitFolderOfKey } from '@/app/forevector/git/versions'
import { fvMessages as t } from '@/app/forevector/messages'
import { teamFilePlace } from '@/app/forevector/team-files/place'
import { takeUpdate, updateReady } from '@/app/forevector/updates'
import { diskPathOf } from '@/app/forevector/versions/agents/branch-target'
import { branchShownIn } from '@/app/forevector/versions/app/tabs'
import { branchesOf } from '@/app/forevector/versions/model'
import { useWorkStore } from '@/app/forevector/work/use'
import { useAppMenu } from '@/app/shell/menu/app-menu'
import { useDocumentNameRename } from '@/app/shell/menu/document-name'
import { runMenuAction } from '@/app/shell/menu/entry'
import { appMenuShortcutLabel } from '@/app/shell/menu/shortcut'
import { CloudDocumentStatusHost } from '@/components/cloud/integration'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import { sidebar } from '@/theme/forevector/left-pane'

import FileColorProfileDialog from './design/FileColorProfileDialog.vue'
import GitPlace from './git/GitPlace.vue'
import MainMenuEntries from './MainMenuEntries.vue'
import BranchMenu from './versions/branches/BranchMenu.vue'
import BranchSaveStatus from './versions/branches/BranchSaveStatus.vue'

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

// Where the file lives: its team space, the folder it was saved in, or the drafts. A branch's tab
// keeps no file of its own: it names the folder of main's file, which it reaches by merge.
const cloud = useCloudDocumentStatus(() => store.getStorageBinding())
const work = useWorkStore()
const mainFile = computed(() => {
  const shown = branchShownIn(store)
  const branch = shown ? branchesOf(work.snapshot.value).get(shown) : undefined
  return branch ? (diskPathOf(branch.fileKey) ?? gitFolderOfKey(branch.fileKey)) : null
})
// Where a team file lives, said plainly: on members' devices, or also on the team server.
const teamFiles = useMessages('work/team-files')
const where = computed(() => {
  switch (teamFilePlace(store)) {
    case 'devices':
      return teamFiles.value.onMembersDevices
    case 'server':
      return teamFiles.value.alsoOnServer
    case 'kept':
      return teamFiles.value.keptOnServer
    default:
      return null
  }
})
const location = computed(() => {
  void store.state.documentName
  const team = cloud.location.value
  if (team) return team.workspace ?? team.host
  const binding = store.getStorageBinding()
  const gitFolder = isGitBinding(binding) ? gitFolderOf(binding) : null
  const path = store.getDocumentFilePath() ?? gitFolder ?? mainFile.value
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
  <!--
    Forevector: the measured pane head (theme/forevector/left-pane.ts): the file name and the 24px
    sidebar toggle in a 40px row, the file location and save state under them, a separator below.
  -->
  <header data-test-id="fv-file-header" class="shrink-0 border-b border-border pb-1.5">
    <div :class="sidebar.header">
      <input
        v-if="editingName"
        ref="nameInput"
        data-test-id="app-document-name-input"
        :class="sidebar.headerInput"
        :value="store.state.documentName"
        @blur="commitRename($event)"
        @keydown="rename.onKeydown"
      />
      <AppDropdownMenuRoot v-else>
        <DropdownMenuTrigger
          data-test-id="app-document-name"
          :class="sidebar.headerName"
          @dblclick="startRename"
        >
          <span class="truncate">{{ store.state.documentName }}</span>
          <icon-lucide-chevron-down :class="sidebar.headerChevron" />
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
              <template v-if="updateReady">
                <DropdownMenuSeparator :class="menuCls.separator" />
                <DropdownMenuItem
                  data-test-id="fv-file-update"
                  :class="menuCls.item"
                  @select="chosen = takeUpdate"
                >
                  <span class="flex-1">{{ updateReady.label }}</span>
                </DropdownMenuItem>
              </template>
            </MenuScrollArea>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </AppDropdownMenuRoot>
      <div class="flex-1" />
      <CloudDocumentStatusHost />
      <IconButton
        :label="`${t.hideUI} (${appMenuShortcutLabel('toggle-ui')})`"
        data-test-id="app-toggle-ui"
        size="xs"
        @click="store.state.showUI = !store.state.showUI"
      >
        <icon-lucide-panel-left data-direction="reading" class="size-4" />
      </IconButton>
    </div>
    <div data-test-id="fv-file-location" :class="sidebar.headerDetail">
      <span class="truncate">{{ location }}</span>
      <!-- Forevector: the file's branch menu (versions), main or the branch this tab shows. -->
      <BranchMenu />
      <span class="shrink-0">{{ saveLabel }}</span>
    </div>
    <div v-if="where" data-test-id="fv-file-where" :class="sidebar.headerDetail">
      <Tip :label="where" lazy as-child>
        <span class="truncate">{{ where }}</span>
      </Tip>
    </div>
    <!-- Forevector: a file in a git folder: its repository and branch, quietly (app/forevector/git). -->
    <GitPlace />
    <BranchSaveStatus />
    <FileColorProfileDialog
      :profile-name="pendingName"
      @choose="changeProfile"
      @cancel="pendingProfile = null"
    />
  </header>
</template>
