<script setup lang="ts">
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuSeparator
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import type { TaskCard } from '@/app/forevector/versions/board/card'
import { STAGES } from '@/app/forevector/work/model'
import type { Stage } from '@/app/forevector/work/types'
import { BOARD_COLUMN_CAP, stageStep } from '@/app/home/files/model'
import type { HomeFiles } from '@/app/home/files/use'
import { useInterfaceDirection } from '@/app/i18n/direction'
import WorkStageIcon from '@/components/forevector/work/WorkStageIcon.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import type { PointerDrag } from '@/components/ui/drop/usePointerDrag'
import AppContextMenuRoot from '@/components/ui/menu/AppContextMenuRoot.vue'
import AppContextMenuTrigger from '@/components/ui/menu/AppContextMenuTrigger.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import boardTheme from '@/theme/forevector/work/board'

import BoardCardView from './BoardCard.vue'
import { useStageNames } from './stages'
import type { BoardCard, BoardCards } from './useBoardCards'

/**
 * Forevector: one stage's column on the Board, Aura's (aura-shell
 * `components/ui/workspace-dashboard.tsx:116-207`): the stage's glyph, name and count and a + that
 * makes a task in it, its task cards newest first, ten until "Show N more", and while a card is
 * carried over it the outline saying where it goes. A card shows its task's details on a click or
 * Enter and opens its work on a Shift-click (`useBoardCards`), moves a column with Alt+Arrow, and its menu moves it to any stage or archives it; a move by hand
 * holds until the task's branch next changes. In a file's lane of the "By file" lens the column
 * draws no header of its own.
 */
const {
  stage,
  items,
  files,
  board,
  drag,
  dropKey = undefined,
  header = true
} = defineProps<{
  stage: Stage
  items: readonly BoardCard[]
  files: HomeFiles
  board: BoardCards
  drag: PointerDrag<TaskCard>
  /** What a card dropped here is dropped on; the stage unless given. */
  dropKey?: string
  header?: boolean
}>()
const emit = defineEmits<{ create: [stage: Stage] }>()

const t = useMessages('work/home')
const ui = tv(boardTheme)()
const menuUI = useMenuUI()
const stageNames = useStageNames()
const direction = useInterfaceDirection()
const expanded = ref(false)
const key = computed(() => dropKey ?? stage)
const shown = computed(() => (expanded.value ? items : items.slice(0, BOARD_COLUMN_CAP)))

function keydown(event: KeyboardEvent, item: BoardCard) {
  if (event.target !== event.currentTarget) return
  if (event.key === 'Enter') {
    event.preventDefault()
    board.select(item.card, event)
  }
  if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
    event.preventDefault()
    if (!item.writable) return
    // Alt+Arrow follows the columns as they stand, so it turns round when they run right to left.
    const forward = (event.key === 'ArrowRight') !== (direction.value === 'rtl')
    const next = stageStep(item.card.stage, forward ? 1 : -1)
    if (next) board.move(item.card, next)
  }
}
</script>

<template>
  <section
    v-test-id="`home-board-column-${key}`"
    :class="ui.column()"
    :aria-label="t.boardColumnTasks({ stage: stageNames[stage] })"
    :data-drag-over="drag.over.value === key"
    v-bind="drag.target(key)"
  >
    <header v-if="header" :class="ui.columnHeader()">
      <WorkStageIcon :stage="stage" />
      <h2 :class="ui.columnTitle()">{{ stageNames[stage] }}</h2>
      <span :class="ui.columnCount()">{{ items.length }}</span>
      <IconButton
        :data-test-id="`home-board-new-${stage}`"
        :class="ui.columnAdd()"
        :label="t.newTaskIn({ stage: stageNames[stage] })"
        @click="emit('create', stage)"
      >
        <icon-lucide-plus />
      </IconButton>
    </header>
    <div :class="ui.columnContent()">
      <AppContextMenuRoot v-for="item in shown" :key="item.card.id">
        <AppContextMenuTrigger as-child>
          <div
            v-test-id="`home-board-card-${item.card.task.handle}`"
            :data-board-task="item.card.task.id"
            :class="ui.card()"
            role="button"
            tabindex="0"
            :aria-label="item.card.task.title"
            v-on="item.writable ? drag.source(item.card) : {}"
            @click="board.select(item.card, $event)"
            @keydown="keydown($event, item)"
          >
            <BoardCardView :item="item" :files="files" @act="board.act(item.card, $event)" />
          </div>
        </AppContextMenuTrigger>
        <ContextMenuPortal>
          <ContextMenuContent :class="menuUI.content">
            <ContextMenuItem
              v-for="other in STAGES"
              :key="other"
              :class="menuUI.item"
              :disabled="item.card.stage === other || !item.writable"
              @select="board.move(item.card, other)"
            >
              {{ t.moveToStage({ stage: stageNames[other] }) }}
            </ContextMenuItem>
            <ContextMenuSeparator :class="menuUI.separator" />
            <ContextMenuItem
              :class="menuUI.item"
              :disabled="!item.writable"
              @select="board.archive(item.card)"
            >
              {{ t.archiveTask }}
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenuPortal>
      </AppContextMenuRoot>
      <AppButton
        v-if="items.length > BOARD_COLUMN_CAP"
        size="xs"
        variant="ghost"
        :class="ui.more()"
        @click="expanded = !expanded"
      >
        {{ expanded ? t.showLess : t.showMore(items.length - BOARD_COLUMN_CAP) }}
      </AppButton>
    </div>
    <div v-if="drag.over.value === key" :class="ui.drop()">
      <span :class="ui.dropText()">{{ t.moveToStage({ stage: stageNames[stage] }) }}</span>
    </div>
  </section>
</template>
