<script setup lang="ts">
/**
 * The file's local styles, as Figma UI3 lists them in the right panel with nothing selected
 * (research/figma-design-panel.md at the Forevector root): a secondary label per kind on a 32px
 * row, then a 30px row per style with its 16px swatch or "Ag", text styles followed by their size
 * and line height. A name with slashes sits under its folder, which stays open: Forevector draws
 * no accordions. A row opens the style's editor beside it; its menu renames, duplicates, deletes
 * and regroups the style and selects what uses it; dragging a row reorders and regroups it.
 */
import { useEventListener } from '@vueuse/core'
import { compact } from 'es-toolkit'
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, nextTick, shallowRef, useTemplateRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import type { ListedStyleKind, LocalStyleGroup, LocalStyleRow } from '@/app/forevector/styles'
import { deleteStyles, selectStyleUsers } from '@/app/forevector/styles/authoring'
import StyleEditorPopover from '@/components/forevector/styles/StyleEditorPopover.vue'
import StyleSwatch from '@/components/forevector/styles/StyleSwatch.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppContextMenuRoot from '@/components/ui/menu/AppContextMenuRoot.vue'
import AppContextMenuTrigger from '@/components/ui/menu/AppContextMenuTrigger.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'
import { styleList } from '@/theme/forevector/styles'

const { groups } = defineProps<{ groups: readonly LocalStyleGroup[] }>()
const store = useEditorStore()
const t = useMessages('panels/styles')
const cls = tv(styleList)()
const menu = useMenuUI({ content: 'w-60', item: 'justify-start gap-2' })
const dangerItem = useMenuUI({ item: 'justify-start gap-2 text-error' }).item

const kindLabels = computed<Record<ListedStyleKind, string>>(() => ({
  text: t.value.textStyles,
  fill: t.value.colorStyles,
  effect: t.value.effectStyles,
  grid: t.value.gridStyles
}))

const root = useTemplateRef<HTMLElement>('root')

function rowsOf(kind: ListedStyleKind): LocalStyleRow[] {
  return groups.find((group) => group.kind === kind)?.folders.flatMap((f) => f.rows) ?? []
}

function foldersOf(kind: ListedStyleKind): string[] {
  const names = groups.find((group) => group.kind === kind)?.folders.map((f) => f.name) ?? []
  return names.filter((name) => name !== '')
}

/** The styles in a folder and the folders inside it. */
function stylesUnder(kind: ListedStyleKind, folder: string): LocalStyleRow[] {
  return rowsOf(kind).filter((row) => row.folder === folder || row.folder.startsWith(`${folder}/`))
}

function joinName(folder: string, leaf: string): string {
  return folder ? `${folder}/${leaf}` : leaf
}

// The editor beside a row

const editing = shallowRef<{ id: string; kind: ListedStyleKind; focusName: boolean } | null>(null)
const editorOpen = shallowRef(false)
const anchor = shallowRef<HTMLElement | null>(null)

function rowElement(id: string): HTMLElement | null {
  return root.value?.querySelector<HTMLElement>(`[data-style-id="${CSS.escape(id)}"]`) ?? null
}

/** Opens a style's editor beside its row; `focusName` puts its name in edit, selected. */
async function openEditor(id: string, kind: ListedStyleKind, focusName = false) {
  await nextTick()
  const row = rowElement(id)
  if (!row) return
  anchor.value = row
  editing.value = { id, kind, focusName }
  editorOpen.value = true
}

defineExpose({ openEditor })

// Renaming in place

const renaming = shallowRef<string | null>(null)
const renameInput = useTemplateRef<HTMLInputElement[]>('renameInput')
const styleKey = (id: string) => `style:${id}`
const folderKey = (kind: ListedStyleKind, folder: string) => `folder:${kind}:${folder}`

async function startRename(key: string) {
  renaming.value = key
  await nextTick()
  renameInput.value?.[0]?.select()
}

function inputValue(event: Event): string {
  return event.target instanceof HTMLInputElement ? event.target.value : ''
}

function finishStyleRename(row: LocalStyleRow, value: string) {
  if (renaming.value !== styleKey(row.id)) return
  renaming.value = null
  const leaf = value.trim()
  if (!leaf || leaf === row.leaf) return
  store.renameSharedStyles([{ id: row.id, name: joinName(row.folder, leaf) }])
}

/** Renames a folder: every style in it and in the folders inside it takes the new path. */
function finishFolderRename(kind: ListedStyleKind, folder: string, value: string) {
  if (renaming.value !== folderKey(kind, folder)) return
  renaming.value = null
  const next = compact(value.split('/').map((part) => part.trim())).join('/')
  if (!next || next === folder) return
  store.renameSharedStyles(
    stylesUnder(kind, folder).map((row) => ({
      id: row.id,
      name: next + row.name.slice(folder.length)
    })),
    'Rename group'
  )
}

// Menu actions

function duplicate(row: LocalStyleRow) {
  store.duplicateSharedStyle(row.id, row.name)
}

function moveToGroup(row: LocalStyleRow, folder: string) {
  store.renameSharedStyles([{ id: row.id, name: joinName(folder, row.leaf) }], 'Move style')
}

/** Moves the style into a new group, named for its kind's free "Group", and renames that. */
async function newGroup(row: LocalStyleRow, kind: ListedStyleKind) {
  const taken = new Set(foldersOf(kind))
  const base = t.value.newGroupName
  let folder: string = base
  for (let index = 2; taken.has(folder); index++) folder = `${base} ${index}`
  moveToGroup(row, folder)
  await startRename(folderKey(kind, folder))
}

/** Takes a folder's styles up a level, out of it. */
function ungroup(kind: ListedStyleKind, folder: string) {
  const parent = folder.split('/').slice(0, -1).join('/')
  store.renameSharedStyles(
    stylesUnder(kind, folder).map((row) => ({
      id: row.id,
      name: joinName(parent, row.name.slice(folder.length + 1))
    })),
    'Ungroup styles'
  )
}

async function remove(ids: readonly string[]) {
  if (editing.value && ids.includes(editing.value.id)) editorOpen.value = false
  await deleteStyles(store, ids)
}

function selectUsers(id: string) {
  void selectStyleUsers(store, id)
}

// Dragging to reorder and regroup

interface Drop {
  kind: ListedStyleKind
  /** The style it goes before, or null for after the kind's last. */
  before: string | null
  folder: string
  /** Where the line shows: on a row's top or bottom edge, or over a folder it goes into. */
  line: { id: string; edge: 'top' | 'bottom' } | null
  into: string | null
}

/** Rows move once the pointer has gone this far, so a click stays a click. */
const DRAG_START_PX = 4
let press: { row: LocalStyleRow; kind: ListedStyleKind; y: number } | null = null
let dragged = false
const dragging = shallowRef<string | null>(null)
const drop = shallowRef<Drop | null>(null)

/** The style after `id` in its kind's order, the dragged one left out. */
function nextStyle(kind: ListedStyleKind, id: string, dragged: string): string | null {
  const ids = store
    .listSharedStyles(kind)
    .map((style) => style.id)
    .filter((other) => other !== dragged)
  return ids[ids.indexOf(id) + 1] ?? null
}

function dropAt(kind: ListedStyleKind, y: number, draggedId: string): Drop | null {
  const targets = [
    ...(root.value?.querySelectorAll<HTMLElement>(`[data-drop-kind="${kind}"]`) ?? [])
  ]
  const target = targets.find((el) => y <= el.getBoundingClientRect().bottom) ?? targets.at(-1)
  if (!target) return null
  const folder = target.dataset.folder
  if (folder !== undefined) {
    const last = rowsOf(kind).findLast((row) => row.folder === folder && row.id !== draggedId)
    return {
      kind,
      before: last ? nextStyle(kind, last.id, draggedId) : null,
      folder,
      line: null,
      into: folder
    }
  }
  const id = target.dataset.styleId
  const row = rowsOf(kind).find((entry) => entry.id === id)
  if (!row) return null
  const box = target.getBoundingClientRect()
  return y < box.top + box.height / 2
    ? { kind, before: row.id, folder: row.folder, line: { id: row.id, edge: 'top' }, into: null }
    : {
        kind,
        before: nextStyle(kind, row.id, draggedId),
        folder: row.folder,
        line: { id: row.id, edge: 'bottom' },
        into: null
      }
}

function pressRow(event: PointerEvent, row: LocalStyleRow, kind: ListedStyleKind) {
  if (event.button !== 0 || renaming.value) return
  dragged = false
  press = { row, kind, y: event.clientY }
}

useEventListener(window, 'pointermove', (event: PointerEvent) => {
  if (!press) return
  if (!dragging.value && Math.abs(event.clientY - press.y) < DRAG_START_PX) return
  dragging.value = press.row.id
  drop.value = dropAt(press.kind, event.clientY, press.row.id)
})

useEventListener(window, 'pointerup', () => {
  const pressed = press
  const target = drop.value
  const moved = dragging.value !== null
  press = null
  dragging.value = null
  drop.value = null
  if (!pressed || !moved) return
  dragged = true
  if (!target) return
  const { row, kind } = pressed
  let before = target.before
  if (before === row.id) {
    const ids = store.listSharedStyles(kind).map((style) => style.id)
    before = ids[ids.indexOf(row.id) + 1] ?? null
  }
  store.moveSharedStyle(row.id, { before, name: joinName(target.folder, row.leaf) })
})

function clickRow(row: LocalStyleRow, kind: ListedStyleKind) {
  if (dragged) {
    dragged = false
    return
  }
  void openEditor(row.id, kind)
}

function lineAt(id: string, edge: 'top' | 'bottom'): boolean {
  return drop.value?.line?.id === id && drop.value.line.edge === edge
}
</script>

<template>
  <div ref="root">
    <div
      v-for="group in groups"
      :key="group.kind"
      data-test-id="fv-style-group"
      :data-style-kind="group.kind"
    >
      <h4 :class="cls.kind()">{{ kindLabels[group.kind] }}</h4>
      <ul :class="cls.list()" :aria-label="kindLabels[group.kind]">
        <template v-for="folder in group.folders" :key="folder.name">
          <li v-if="folder.name" :class="cls.item()">
            <input
              v-if="renaming === folderKey(group.kind, folder.name)"
              ref="renameInput"
              :class="cls.input()"
              :value="folder.name"
              :aria-label="t.rename"
              @keydown.stop
              @keydown.enter="($event.target as HTMLInputElement).blur()"
              @keydown.escape="renaming = null"
              @blur="finishFolderRename(group.kind, folder.name, inputValue($event))"
            />
            <AppContextMenuRoot v-else :modal="false">
              <AppContextMenuTrigger as-child>
                <div
                  :class="cls.folder()"
                  data-test-id="fv-style-folder"
                  :data-drop-kind="group.kind"
                  :data-folder="folder.name"
                  :data-drop="(drop?.kind === group.kind && drop.into === folder.name) || undefined"
                  @dblclick="startRename(folderKey(group.kind, folder.name))"
                >
                  <icon-lucide-folder :class="cls.folderIcon()" aria-hidden="true" />
                  <span :class="cls.name()">{{ folder.name }}</span>
                </div>
              </AppContextMenuTrigger>
              <ContextMenuPortal>
                <ContextMenuContent :class="menu.content" data-test-id="fv-style-folder-menu">
                  <ContextMenuItem
                    :class="menu.item"
                    @select="startRename(folderKey(group.kind, folder.name))"
                  >
                    <icon-lucide-pencil :class="menu.icon" />
                    {{ t.rename }}
                  </ContextMenuItem>
                  <ContextMenuItem :class="menu.item" @select="ungroup(group.kind, folder.name)">
                    <icon-lucide-folder-output :class="menu.icon" />
                    {{ t.ungroup }}
                  </ContextMenuItem>
                  <ContextMenuSeparator :class="menu.separator" />
                  <ContextMenuItem
                    :class="dangerItem"
                    @select="remove(stylesUnder(group.kind, folder.name).map((row) => row.id))"
                  >
                    <icon-lucide-trash-2 :class="menu.icon" />
                    {{ t.deleteGroup(stylesUnder(group.kind, folder.name).length) }}
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenuPortal>
            </AppContextMenuRoot>
          </li>
          <li v-for="style in folder.rows" :key="style.id" :class="cls.item()">
            <div v-if="lineAt(style.id, 'top')" :class="[cls.dropLine(), '-top-px']" />
            <input
              v-if="renaming === styleKey(style.id)"
              ref="renameInput"
              :class="cls.input()"
              :value="style.leaf"
              :aria-label="t.rename"
              @keydown.stop
              @keydown.enter="($event.target as HTMLInputElement).blur()"
              @keydown.escape="renaming = null"
              @blur="finishStyleRename(style, inputValue($event))"
            />
            <AppContextMenuRoot v-else :modal="false">
              <AppContextMenuTrigger as-child>
                <div :data-drop-kind="group.kind" :data-style-id="style.id">
                  <button
                    type="button"
                    :class="cls.row()"
                    data-test-id="fv-style-row"
                    :data-in-folder="folder.name ? '' : undefined"
                    :data-editing="(editorOpen && editing?.id === style.id) || undefined"
                    :data-dragging="dragging === style.id || undefined"
                    @pointerdown="pressRow($event, style, group.kind)"
                    @click="clickRow(style, group.kind)"
                    @dblclick="startRename(styleKey(style.id))"
                  >
                    <StyleSwatch :kind="group.kind" :swatch="style.swatch" />
                    <span :class="cls.name()">{{ style.leaf }}</span>
                    <span v-if="style.metrics" :class="cls.metrics()">· {{ style.metrics }}</span>
                  </button>
                  <IconButton
                    :class="cls.action()"
                    :label="t.editStyle"
                    data-test-id="fv-style-row-edit"
                    @click="openEditor(style.id, group.kind)"
                  >
                    <icon-lucide-sliders-horizontal class="size-3.5" />
                  </IconButton>
                </div>
              </AppContextMenuTrigger>
              <ContextMenuPortal>
                <ContextMenuContent :class="menu.content" data-test-id="fv-style-row-menu">
                  <MenuScrollArea>
                    <ContextMenuItem :class="menu.item" @select="openEditor(style.id, group.kind)">
                      <icon-lucide-sliders-horizontal :class="menu.icon" />
                      {{ t.editStyle }}
                    </ContextMenuItem>
                    <ContextMenuItem
                      :class="menu.item"
                      data-test-id="fv-style-select-users"
                      @select="selectUsers(style.id)"
                    >
                      <icon-lucide-mouse-pointer-click :class="menu.icon" />
                      {{ t.selectAllWithStyle }}
                    </ContextMenuItem>
                    <ContextMenuSeparator :class="menu.separator" />
                    <ContextMenuItem :class="menu.item" @select="startRename(styleKey(style.id))">
                      <icon-lucide-pencil :class="menu.icon" />
                      {{ t.rename }}
                    </ContextMenuItem>
                    <ContextMenuItem
                      :class="menu.item"
                      data-test-id="fv-style-duplicate"
                      @select="duplicate(style)"
                    >
                      <icon-lucide-copy :class="menu.icon" />
                      {{ t.duplicate }}
                    </ContextMenuItem>
                    <ContextMenuSub>
                      <ContextMenuSubTrigger :class="menu.subTrigger">
                        <icon-lucide-folder-input :class="menu.icon" />
                        <span class="flex-1">{{ t.moveToGroup }}</span>
                        <icon-lucide-chevron-right data-direction="reading" :class="menu.icon" />
                      </ContextMenuSubTrigger>
                      <ContextMenuPortal>
                        <ContextMenuSubContent :class="menu.content">
                          <MenuScrollArea>
                            <ContextMenuItem
                              :class="menu.item"
                              :disabled="style.folder === ''"
                              @select="moveToGroup(style, '')"
                            >
                              {{ t.noGroup }}
                            </ContextMenuItem>
                            <ContextMenuItem
                              v-for="name in foldersOf(group.kind)"
                              :key="name"
                              :class="menu.item"
                              :disabled="name === style.folder"
                              @select="moveToGroup(style, name)"
                            >
                              {{ name }}
                            </ContextMenuItem>
                            <ContextMenuSeparator :class="menu.separator" />
                            <ContextMenuItem
                              :class="menu.item"
                              @select="newGroup(style, group.kind)"
                            >
                              <icon-lucide-folder-plus :class="menu.icon" />
                              {{ t.newGroup }}
                            </ContextMenuItem>
                          </MenuScrollArea>
                        </ContextMenuSubContent>
                      </ContextMenuPortal>
                    </ContextMenuSub>
                    <ContextMenuSeparator :class="menu.separator" />
                    <ContextMenuItem
                      :class="dangerItem"
                      data-test-id="fv-style-delete"
                      @select="remove([style.id])"
                    >
                      <icon-lucide-trash-2 :class="menu.icon" />
                      {{ t.delete }}
                    </ContextMenuItem>
                  </MenuScrollArea>
                </ContextMenuContent>
              </ContextMenuPortal>
            </AppContextMenuRoot>
            <div v-if="lineAt(style.id, 'bottom')" :class="[cls.dropLine(), '-bottom-px']" />
          </li>
        </template>
      </ul>
    </div>
    <StyleEditorPopover
      v-if="editing"
      v-model:open="editorOpen"
      :style-id="editing.id"
      :kind="editing.kind"
      :reference="anchor"
      :focus-name="editing.focusName"
    />
  </div>
</template>
