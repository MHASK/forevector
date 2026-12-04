<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import type { TaskCard } from '@/app/forevector/versions/board/card'
import { fileLanes } from '@/app/forevector/versions/board/files'
import { STAGES } from '@/app/forevector/work/model'
import type { Stage } from '@/app/forevector/work/types'
import type { HomeFiles } from '@/app/home/files/use'
import WorkFileHover from '@/components/forevector/work/card/WorkFileHover.vue'
import WorkStageIcon from '@/components/forevector/work/WorkStageIcon.vue'
import type { PointerDrag } from '@/components/ui/drop/usePointerDrag'
import boardTheme from '@/theme/forevector/work/board'

import BoardColumn from './BoardColumn.vue'
import { useStageNames } from './stages'
import type { BoardCard, BoardCards } from './useBoardCards'

/**
 * Forevector: the Board's "By file" lens, the same cards in another arrangement (Aura's "one
 * store, many lenses"): the stages' names once over the lanes, then a lane per file, its name with
 * its preview on hover over its task cards in their stage columns, and tasks that point at no file
 * last. A card carried into another cell of its lane, or any lane, takes that cell's stage.
 */
const { items, files, board, drag } = defineProps<{
  items: readonly BoardCard[]
  files: HomeFiles
  board: BoardCards
  drag: PointerDrag<TaskCard>
}>()
const emit = defineEmits<{ create: [stage: Stage] }>()

const t = useMessages('work/home')
const ui = tv(boardTheme)()
const stageNames = useStageNames()

const lanes = computed(() =>
  fileLanes(items.map((item) => ({ ...item, fileKey: item.card.fileKey, stage: item.card.stage })))
)

function laneName(cards: readonly BoardCard[]): string {
  return cards[0]?.fileName ?? cards[0]?.card.task.target?.label ?? t.value.noFile
}
</script>

<template>
  <div :class="ui.lanesScroll()">
    <div :class="ui.lanes()">
      <div :class="ui.laneStages()">
        <header v-for="stage in STAGES" :key="stage" :class="ui.columnHeader()">
          <WorkStageIcon :stage="stage" />
          <h2 :class="ui.columnTitle()">{{ stageNames[stage] }}</h2>
          <span :class="ui.columnCount()">
            {{ items.filter((item) => item.card.stage === stage).length }}
          </span>
        </header>
      </div>
      <section
        v-for="lane in lanes"
        :key="lane.key ?? ''"
        v-test-id="`home-board-lane-${lane.key ?? 'none'}`"
        :class="ui.lane()"
        :aria-label="t.fileLane({ name: lane.key ? laneName(lane.cards) : t.noFile })"
      >
        <h3 :class="ui.laneHeader()">
          <icon-lucide-file v-if="lane.key" :class="ui.laneIcon()" aria-hidden="true" />
          <WorkFileHover v-if="lane.cards[0]?.row" :row="lane.cards[0].row" :files="files">
            <span :class="ui.laneName()">{{ laneName(lane.cards) }}</span>
          </WorkFileHover>
          <span v-else :class="ui.laneName()">{{
            lane.key ? laneName(lane.cards) : t.noFile
          }}</span>
          <span :class="ui.columnCount()">{{ lane.cards.length }}</span>
        </h3>
        <div :class="ui.laneRow()">
          <BoardColumn
            v-for="stage in STAGES"
            :key="stage"
            :class="ui.laneCell()"
            :stage="stage"
            :items="lane.columns[stage]"
            :files="files"
            :board="board"
            :drag="drag"
            :drop-key="`${stage}|${lane.key ?? ''}`"
            :header="false"
            @create="emit('create', $event)"
          />
        </div>
      </section>
    </div>
  </div>
</template>
