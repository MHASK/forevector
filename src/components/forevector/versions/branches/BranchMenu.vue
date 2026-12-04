<script setup lang="ts">
import { compact } from 'es-toolkit'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, nextTick, shallowRef, useTemplateRef } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { joinRoom } from '@/app/collab/rooms'
import { useEditorStore } from '@/app/editor/active-store'
import { branchActions, type BranchActionId } from '@/app/forevector/reviews/header'
import { branchClashesRef } from '@/app/forevector/reviews/header-facts'
import { branches } from '@/app/forevector/versions/app'
import { quickTaskTitle } from '@/app/forevector/versions/app/auto'
import { useBranchMenu } from '@/app/forevector/versions/app/menu'
import { roomPersonName, type RoomBranch } from '@/app/forevector/versions/app/room-branches'
import { openFileHistory } from '@/app/forevector/versions/history/state'
import { MAIN_NAME } from '@/app/forevector/versions/model'
import { openReview } from '@/app/forevector/versions/review/open'
import type { Branch, MergeBlock } from '@/app/forevector/versions/types'
import { taskSpaceOf } from '@/app/forevector/work/tasks/view/target'
import type { Task } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'
import { toast } from '@/app/shell/ui'
import WorkStageIcon from '@/components/forevector/work/WorkStageIcon.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menuItem, useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'
import branchMenuTheme from '@/theme/forevector/versions/branch-menu'

const store = useEditorStore()
const work = useWorkStore()
const t = useMessages('work/versions')
const clashes = branchClashesRef(store)
const state = useBranchMenu(store, work, () => clashes.value)
const ui = tv(branchMenuTheme)()
const menuCls = useMenuUI({ content: ui.content() })
const itemCls = menuItem({ justify: 'start' })
const rowCls = menuItem({ justify: 'start', class: ui.row() })
const actionCls = menuItem({ justify: 'start', class: ui.action() })

const name = computed(() => state.value.current?.name ?? state.value.roomCurrent?.name ?? MAIN_NAME)
/** The tab is on a branch, its own or one joined in a room. */
const onBranch = computed(() => state.value.current !== null || state.value.roomCurrent !== null)
/** The branch in front still takes work; a closed or merged one only offers the way back. */
const working = computed(() => (state.value.current?.state === 'open' ? state.value.current : null))
const ended = computed(() => state.value.current !== null && working.value === null)

const blockNames = computed<Record<MergeBlock, string>>(() => ({
  'not-open': t.value.blockNotOpen,
  agent: t.value.blockAgent,
  'no-approval': t.value.blockNoApproval,
  'changes-requested': t.value.blockChangesRequested,
  conflicts: t.value.blockConflicts
}))
const actions = computed(() =>
  branchActions({
    open: working.value !== null,
    canEdit: state.value.canEdit,
    clashes: clashes.value,
    blocks: state.value.blocks
  })
)
const actionLabels = computed<Record<BranchActionId, string>>(() => ({
  resolve: t.value.resolveConflicts,
  'merge-into-main': t.value.mergeIntoMain
}))

/**
 * A chosen entry runs once the menu has closed and given focus back, as the file menu's do, so a
 * tab it opens or a toast it shows is not taken as focus outside.
 */
const chosen = shallowRef<(() => Promise<unknown>) | null>(null)
function choose(run: () => Promise<unknown>) {
  chosen.value = run
}
function runChosen() {
  const run = chosen.value
  chosen.value = null
  run?.().catch((error: unknown) => {
    toast.error(errorMessage(error))
  })
}

const open = shallowRef(false)
const naming = shallowRef(false)
const draft = shallowRef('')
const nameInput = useTemplateRef<HTMLInputElement>('nameInput')

function onOpenChange(next: boolean) {
  open.value = next
  if (!next) {
    naming.value = false
    draft.value = ''
  }
}

async function startNaming() {
  naming.value = true
  await nextTick()
  nameInput.value?.focus()
}

/** Makes a task named `title` on this file and starts its branch from main. */
async function newBranch(title: string) {
  const fileKey = state.value.fileKey
  if (!fileKey) return
  const snapshot = work.snapshot.value
  const made = await work.createTask({
    space: taskSpaceOf(store, snapshot),
    title: title || quickTaskTitle(store.state.documentName, roomPersonName(), Date.now()),
    assignees: [work.actor.user],
    target: { fileKey, label: store.state.documentName }
  })
  await branches.startTaskBranch(made.id, { fileKey })
}

function commitName() {
  const title = draft.value.trim()
  naming.value = false
  draft.value = ''
  choose(() => newBranch(title))
  open.value = false
}

function onNamingKey(event: KeyboardEvent) {
  // The menu's own keys (typeahead, arrows) stay out of the field.
  event.stopPropagation()
  if (event.key === 'Enter') {
    event.preventDefault()
    commitName()
  } else if (event.key === 'Escape') {
    event.preventDefault()
    naming.value = false
    draft.value = ''
  }
}

function switchTo(branch: Branch | null) {
  const fileKey = state.value.fileKey
  if (!fileKey) return
  // In a branch's room this device does not hold, main is the room the branch came from.
  const mainRoom = state.value.roomCurrent?.mainRoom
  if (!branch && mainRoom) {
    choose(async () => joinLive(mainRoom, MAIN_NAME))
    return
  }
  choose(() => (branch ? branches.openBranch(branch.id) : branches.openMain(fileKey)))
}

/** Joins a room in a tab of its own, which comes to the front: the person chose it. */
function joinLive(room: string, tabName: string) {
  if (!joinRoom(room, { tabName })) throw new Error(t.value.joinFailed)
}

function joinBranch(branch: RoomBranch) {
  const room = branch.room
  if (room) choose(async () => joinLive(room, branch.name))
}

function start(task: Task) {
  choose(() => branches.startTaskBranch(task.id, { fileKey: state.value.fileKey ?? undefined }))
}

function requestReview(branch: Branch) {
  choose(async () => {
    const round = await branches.requestBranchReview(branch.id)
    toast.info(t.value.reviewRequested({ n: round.n }))
  })
}

function close(branch: Branch) {
  choose(async () => {
    await branches.closeTaskBranch(branch.id)
    toast.info(t.value.branchClosed({ branch: branch.name }))
  })
}

function review(branch: Branch) {
  choose(async () => openReview(branch.id))
}

/** A room branch's detail line: its task, and who made it. */
function roomDetail(branch: RoomBranch): string {
  const task = branch.task ? `${branch.task.handle} · ${branch.task.title}` : null
  return compact([task, branch.byName]).join(' · ')
}

function backToMain() {
  const fileKey = state.value.fileKey
  if (!fileKey) return
  branches.openMain(fileKey).catch((error: unknown) => {
    toast.error(errorMessage(error))
  })
}
</script>

<template>
  <!-- Forevector: the file's branch menu in the file header, after Aura's branch switcher. The
       button names the line the tab is on, main or a branch; the menu lists main and the file's
       open branches, the person's own first, each with its task and stage, and switches the tab's
       view by opening that line's document. On an open branch, the branch's own actions come
       first, as Figma's branch menu has them (reviews/header.ts, branchActions): Resolve
       conflicts while it clashes with main, and Merge into main, disabled with the reason while
       this person may not merge; each opens the Review screen, where the merge dialog is. Then
       the branches; "New branch…" names a task and starts its branch, and the file's not-started
       tasks can start theirs. On a branch: Review changes, Request review and Close branch. A
       branch shared in a room of its own says so to whoever would join it; in a peer-to-peer
       room, the branches its members made are listed too, each joined live, and in a branch's
       room its main row goes back to main's room. Once the branch in front was closed or merged,
       a quiet "Back to main" sits beside the button; nothing moves the view until it is pressed. -->
  <AppDropdownMenuRoot v-if="state.fileKey" :open="open" @update:open="onOpenChange">
    <DropdownMenuTrigger
      data-test-id="fv-branch-menu"
      :class="ui.trigger()"
      :aria-label="t.branchMenuLabel({ name })"
    >
      <icon-lucide-git-branch :class="ui.triggerIcon()" />
      <span :class="ui.triggerName()">{{ name }}</span>
      <icon-lucide-chevron-down :class="ui.triggerIcon()" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="start"
        :side-offset="4"
        :class="menuCls.content"
        @close-auto-focus="runChosen"
      >
        <MenuScrollArea>
          <template v-if="working && actions.length">
            <DropdownMenuItem
              v-for="action in actions"
              :key="action.id"
              v-test-id="action.id === 'resolve' ? 'fv-branch-resolve' : 'fv-branch-merge'"
              :class="actionCls"
              :disabled="action.blocked !== null"
              @select="review(working)"
            >
              <icon-lucide-git-compare-arrows v-if="action.id === 'resolve'" />
              <icon-lucide-git-merge v-else />
              <span :class="ui.actionMain()">
                <span>{{ actionLabels[action.id] }}</span>
                <span v-if="action.blocked" :class="ui.actionDetail()">
                  {{ blockNames[action.blocked] }}
                </span>
              </span>
            </DropdownMenuItem>
            <DropdownMenuSeparator :class="menuCls.separator" />
          </template>
          <DropdownMenuLabel :class="menuCls.label">{{ t.branchesTitle }}</DropdownMenuLabel>
          <DropdownMenuItem data-test-id="fv-branch-main" :class="rowCls" @select="switchTo(null)">
            <icon-lucide-check v-if="!onBranch" data-current :class="ui.rowIcon()" />
            <icon-lucide-git-branch v-else :class="ui.rowIcon()" />
            <span :class="ui.rowMain()">
              <span :class="ui.rowLine()">
                <span :class="ui.rowName()">{{ MAIN_NAME }}</span>
                <span v-if="!onBranch" class="sr-only">{{ t.current }}</span>
              </span>
              <span :class="ui.rowDetail()">
                <span :class="ui.rowDetailText()">{{
                  state.shared ? t.mainDetailLive : t.mainDetail
                }}</span>
              </span>
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem
            v-for="row in state.rows"
            :key="row.branch.id"
            v-test-id="`fv-branch-row-${row.branch.name}`"
            :class="rowCls"
            @select="switchTo(row.branch)"
          >
            <icon-lucide-check v-if="row.current" data-current :class="ui.rowIcon()" />
            <icon-lucide-git-branch v-else :class="ui.rowIcon()" />
            <span :class="ui.rowMain()">
              <span :class="ui.rowLine()">
                <span :class="ui.rowName()">{{ row.branch.name }}</span>
                <span v-if="row.current" class="sr-only">{{ t.current }}</span>
              </span>
              <span :class="ui.rowDetail()">
                <WorkStageIcon :stage="row.stage" />
                <span v-if="row.task" :class="ui.rowDetailText()">
                  {{ row.task.handle }} · {{ row.task.title }}
                </span>
                <span v-if="row.branch.room && !row.mine" class="shrink-0">
                  · {{ t.joinLive }}
                </span>
              </span>
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem
            v-if="state.roomCurrent"
            v-test-id="`fv-branch-row-${state.roomCurrent.name}`"
            :class="rowCls"
          >
            <icon-lucide-check data-current :class="ui.rowIcon()" />
            <span :class="ui.rowMain()">
              <span :class="ui.rowLine()">
                <span :class="ui.rowName()">{{ state.roomCurrent.name }}</span>
                <span class="sr-only">{{ t.current }}</span>
              </span>
              <span :class="ui.rowDetail()">
                <WorkStageIcon :stage="state.roomCurrent.stage" />
                <span :class="ui.rowDetailText()">{{ roomDetail(state.roomCurrent) }}</span>
              </span>
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem
            v-for="branch in state.roomRows"
            :key="branch.id"
            v-test-id="`fv-branch-room-${branch.name}`"
            :class="rowCls"
            @select="joinBranch(branch)"
          >
            <icon-lucide-git-branch :class="ui.rowIcon()" />
            <span :class="ui.rowMain()">
              <span :class="ui.rowLine()">
                <span :class="ui.rowName()">{{ branch.name }}</span>
              </span>
              <span :class="ui.rowDetail()">
                <WorkStageIcon :stage="branch.stage" />
                <span :class="ui.rowDetailText()">{{ roomDetail(branch) }}</span>
                <span class="shrink-0">· {{ t.joinLive }}</span>
              </span>
            </span>
          </DropdownMenuItem>
          <DropdownMenuSeparator :class="menuCls.separator" />
          <div v-if="naming" :class="ui.naming()">
            <input
              ref="nameInput"
              v-model="draft"
              data-test-id="fv-branch-new-name"
              :class="ui.namingInput()"
              :placeholder="t.newBranchPlaceholder"
              @keydown="onNamingKey"
            />
          </div>
          <DropdownMenuItem
            v-else-if="!state.roomCurrent"
            data-test-id="fv-branch-new"
            :class="itemCls"
            @select.prevent="startNaming"
          >
            <icon-lucide-plus />
            <span class="flex-1">{{ t.newBranch }}</span>
          </DropdownMenuItem>
          <template v-if="state.startable.length && !state.current">
            <DropdownMenuLabel :class="menuCls.label">{{ t.startTasks }}</DropdownMenuLabel>
            <DropdownMenuItem
              v-for="task in state.startable.slice(0, 5)"
              :key="task.id"
              v-test-id="`fv-branch-start-${task.handle}`"
              :class="itemCls"
              @select="start(task)"
            >
              <icon-lucide-play />
              <span class="min-w-0 flex-1 truncate">{{ task.handle }} · {{ task.title }}</span>
            </DropdownMenuItem>
          </template>
          <template v-if="working">
            <DropdownMenuItem
              data-test-id="fv-branch-review"
              :class="itemCls"
              @select="review(working)"
            >
              <icon-lucide-git-compare />
              <span class="flex-1">{{ t.reviewChanges }}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              data-test-id="fv-branch-request-review"
              :class="itemCls"
              @select="requestReview(working)"
            >
              <icon-lucide-git-pull-request-arrow />
              <span class="flex-1">{{ t.requestReview }}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              data-test-id="fv-branch-close"
              :class="itemCls"
              @select="close(working)"
            >
              <icon-lucide-git-branch-minus />
              <span class="flex-1">{{ t.closeBranch }}</span>
            </DropdownMenuItem>
          </template>
          <!-- The file's version history: its versions, merges and agent runs (versions/history). -->
          <DropdownMenuSeparator :class="menuCls.separator" />
          <DropdownMenuItem
            data-test-id="fv-branch-version-history"
            :class="itemCls"
            @select="openFileHistory(store)"
          >
            <icon-lucide-history />
            <span class="flex-1">{{ t.versionHistory }}</span>
          </DropdownMenuItem>
        </MenuScrollArea>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
  <button
    v-if="state.fileKey && ended"
    type="button"
    data-test-id="fv-branch-back-to-main"
    :class="ui.back()"
    @click="backToMain"
  >
    <icon-lucide-undo-2 :class="ui.triggerIcon()" />
    {{ t.backToMain }}
  </button>
</template>
