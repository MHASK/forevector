<script setup lang="ts">
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuSeparator
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, nextTick, useTemplateRef } from 'vue'

import { useInlineRename } from '@open-pencil/vue/editor/inline-rename'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { monogram } from '@/app/forevector/work/monogram'
import type { HomeListColumn } from '@/app/home/files/model'
import type { HomeFiles, HomeListRow } from '@/app/home/files/use'
import { isTauri } from '@/app/tauri/env'
import { useFileFacts } from '@/components/forevector/work/card/useFileFacts'
import WorkFileHover from '@/components/forevector/work/card/WorkFileHover.vue'
import WorkStageIcon from '@/components/forevector/work/WorkStageIcon.vue'
import { cardMenuGroups, type CardMenuAction } from '@/components/home/document/card-menu'
import AppContextMenuRoot from '@/components/ui/menu/AppContextMenuRoot.vue'
import AppContextMenuTrigger from '@/components/ui/menu/AppContextMenuTrigger.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import listTheme from '@/theme/forevector/work/list'

import { useStageNames } from '../board/stages'

/**
 * Forevector: one file on Home's list, Aura's row (aura-shell `components/ui/cloud-home.tsx:377-437`)
 * inside its hover preview: its glyph's empty slot, as the user's 24.png of Aura's Home has it, its
 * name, then the columns chosen under Display (its open work, the count of its open tasks with the
 * most urgent one's stage glyph, where Aura's line changes stand; its project with or without the
 * folder, its owner's face, how long ago it was active). A file has no stage of its own.
 */
const { row, files, display, owners } = defineProps<{
  row: HomeListRow
  files: HomeFiles
  display: readonly HomeListColumn[]
  /** Whether the list knows owners: signed in to a team server. */
  owners: boolean
}>()
const emit = defineEmits<{ delete: [row: HomeListRow] }>()

const t = useMessages('work/home')
const fileMessages = useMessages('files')
const ui = tv(listTheme)()
const menuUI = useMenuUI()
const stageNames = useStageNames()
const facts = useFileFacts(() => row, files)
const openWork = computed(() => (row.ref ? files.openWork.value.get(row.ref.key) : undefined))
const owner = computed(() => files.members.value.find((member) => member.id === row.ownerId))
const writable = computed(() => files.writable(row))

const groups = computed(() => {
  const can: CardMenuAction[] = [...files.actions(row)]
  if (files.movable(row)) can.push('move')
  if (writable.value) can.push('archive')
  const menu = cardMenuGroups(
    {
      actions: t.value.open,
      can,
      hidden: isTauri() ? [] : ['open-in-new-tab'],
      archived: row.archived
    },
    undefined,
    fileMessages.value
  )
  const leave = [
    ...(files.forgettable(row)
      ? [{ id: 'forget', label: fileMessages.value.removeFromRecent, disabled: false }]
      : []),
    ...(files.stored(row)
      ? [{ id: 'delete', label: fileMessages.value.deleteDocument, disabled: false }]
      : [])
  ]
  const last = menu.at(-1)
  for (const item of leave) last?.push(item)
  return menu
})

const nameInput = useTemplateRef<HTMLInputElement>('nameInput')
const rename = useInlineRename<'name'>((_id, value) => void files.rename(row, value))
const renaming = computed(() => rename.editingId.value !== null)
let renameOnClose = false

function run(id: string) {
  if (id === 'open') void files.open(row)
  else if (id === 'open-in-new-tab') void files.openInNewTab(row)
  else if (id === 'copy-link') files.copyLink(row)
  else if (id === 'rename') renameOnClose = true
  else if (id === 'duplicate') void files.duplicate(row)
  else if (id === 'move') files.move(row)
  else if (id === 'archive') void files.setArchived(row, !row.archived)
  else if (id === 'forget') void files.forget(row)
  else if (id === 'delete') emit('delete', row)
}

function menuClosed(event: Event) {
  if (!renameOnClose) return
  renameOnClose = false
  event.preventDefault()
  rename.start('name', files.editableName(row))
  void nextTick(() => rename.focusInput(nameInput.value))
}

function renameKeydown(event: KeyboardEvent) {
  event.stopPropagation()
  rename.onKeydown(event)
}

function openMenuFromKeys(event: KeyboardEvent) {
  if (renaming.value) return
  if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
  event.preventDefault()
  const target = event.currentTarget as HTMLElement
  const box = target.getBoundingClientRect()
  target.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: box.left + box.width / 2,
      clientY: box.top + box.height / 2
    })
  )
}
</script>

<template>
  <AppContextMenuRoot>
    <WorkFileHover :row="row" :files="files">
      <AppContextMenuTrigger as-child>
        <!-- Forevector: while its name is edited the row is no button, so keys and clicks reach
        the field and do not open the file. -->
        <component
          :is="renaming ? 'div' : 'button'"
          v-test-id="`home-list-row-${row.id}`"
          :type="renaming ? undefined : 'button'"
          :class="ui.row()"
          :data-home-row="renaming ? undefined : ''"
          @click="renaming || files.open(row)"
          @keydown="openMenuFromKeys"
        >
          <span :class="ui.glyph()" aria-hidden="true" />
          <input
            v-if="renaming"
            ref="nameInput"
            data-test-id="home-list-row-rename-input"
            :aria-label="fileMessages.cardRename"
            :value="files.editableName(row)"
            :class="ui.rowTitleInput()"
            @blur="rename.commit('name', $event)"
            @keydown="renameKeydown"
            @click.stop
          />
          <span v-else :class="ui.rowTitle()">{{ row.name }}</span>
          <span v-if="display.includes('openWork')" :class="ui.openWork()">
            <template v-if="openWork">
              <WorkStageIcon :stage="openWork.stage" :label="stageNames[openWork.stage]" />
              <span :aria-label="t.openWorkCount(openWork.count)">{{ openWork.count }}</span>
            </template>
          </span>
          <span
            v-if="display.includes('project') || display.includes('projectIcon')"
            :class="ui.project()"
          >
            <icon-lucide-folder v-if="display.includes('projectIcon')" :class="ui.projectIcon()" />
            <span v-if="display.includes('project')" :class="ui.projectName()">{{
              row.project.name
            }}</span>
          </span>
          <template v-if="owners && display.includes('owner')">
            <span
              v-if="owner"
              :class="ui.owner({ color: owner.color })"
              role="img"
              :aria-label="owner.name"
            >
              <img
                v-if="owner.image"
                :src="owner.image"
                alt=""
                draggable="false"
                :class="ui.faceImage()"
              />
              <template v-else>{{ monogram(owner.name) }}</template>
            </span>
            <span v-else :class="ui.ownerUnknown()" aria-hidden="true" />
          </template>
          <time
            v-if="display.includes('lastActive')"
            :datetime="new Date(row.activeAt).toISOString()"
            :class="ui.time()"
            >{{ facts.age.value }}</time
          >
        </component>
      </AppContextMenuTrigger>
    </WorkFileHover>
    <!-- Forevector: the menu of a file card (card-menu.ts), in the reference's groups and
    order: Open, Open in new tab, Copy link | Rename, Duplicate, Move to… | Archive, then Remove
    from recent and Delete. Each is greyed where the file's place cannot do it (row-actions.ts);
    Open in new tab is left out in the browser, which has no tabs. -->
    <ContextMenuPortal>
      <ContextMenuContent :class="menuUI.content" @close-auto-focus="menuClosed">
        <template v-for="(group, index) in groups" :key="index">
          <ContextMenuSeparator v-if="index > 0" :class="menuUI.separator" />
          <ContextMenuItem
            v-for="item in group"
            :key="item.id"
            :class="menuUI.item"
            :disabled="item.disabled"
            :data-test-id="`home-list-row-${item.id}`"
            @select="run(item.id)"
          >
            {{ item.label }}
          </ContextMenuItem>
        </template>
      </ContextMenuContent>
    </ContextMenuPortal>
  </AppContextMenuRoot>
</template>
