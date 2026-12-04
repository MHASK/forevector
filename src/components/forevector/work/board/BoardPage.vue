<script setup lang="ts">
import { useLocalStorage } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, ref, shallowRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { STAGE_STATUS, stageColumns, type TaskCard } from '@/app/forevector/versions/board/card'
import { DEVICE_SPACE, STAGES } from '@/app/forevector/work/model'
import { taskPeople } from '@/app/forevector/work/tasks/view/people'
import type { TaskDraft } from '@/app/forevector/work/tasks/view/target'
import type { SpaceId, Stage } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'
import { boardTab } from '@/app/home/board'
import { ALL_PROJECTS, BOARD_PROJECT_TABS, boardProject, projectsOf } from '@/app/home/files/model'
import { cloudProject } from '@/app/home/files/sources'
import type { HomeFiles } from '@/app/home/files/use'
import TasksCreateDialog, {
  type TaskCreateInput
} from '@/components/forevector/work/tasks/TasksCreateDialog.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import { usePointerDrag } from '@/components/ui/drop/usePointerDrag'
import SegmentedControl from '@/components/ui/select/SegmentedControl.vue'
import boardTheme from '@/theme/forevector/work/board'
import pageTheme from '@/theme/forevector/work/page'

import BoardColumn from './BoardColumn.vue'
import BoardLanes from './BoardLanes.vue'
import BoardProjects from './BoardProjects.vue'
import BoardTaskDetail from './BoardTaskDetail.vue'
import { useBoardCards } from './useBoardCards'

type BoardView = 'all' | 'file'

/**
 * Forevector: the Board, every task in its stage, a task being the work that owns a branch (plans:
 * `versions-build.md`), as Aura's Dashboard page: its 40px header with the view switch at its end
 * (`WorkspacesPage`, `WorkspacesPageHeader`, aura-shell `components/ui/workspaces-page.tsx:12-60`,
 * `dashboard/WorkspacesDashboard.tsx:178-193`), then Aura's `WorkspaceDashboard`
 * (`components/ui/workspace-dashboard.tsx:34-213`): the project tabs (always, at the user's ask,
 * where Aura shows them only for more than one project, :74), the five stage columns, and with
 * nothing to show only the button that makes a task in the project chosen (:109-112). "By file"
 * lays the same cards out in a lane per file. A card drags to another column, or moves with
 * Alt+Arrow or its menu; its task holds the stage until its branch next changes.
 */
const { files } = defineProps<{ files: HomeFiles }>()

const t = useMessages('work/home')
const tasks = useMessages('work/tasks')
const page = tv(pageTheme)()
const ui = tv(boardTheme)()
const work = useWorkStore()
const board = useBoardCards(files)
const detail = board.detail
const view = useLocalStorage<BoardView>('open-pencil:board-view', 'all')

/** A project is on the Board while any of its tasks is (:59-61). */
const projects = computed(() => projectsOf(board.cards.value))
const current = computed(() => boardProject(projects.value, boardTab.value))
const shown = computed(() =>
  board.cards.value.filter(
    (item) => current.value === ALL_PROJECTS || item.project.id === current.value
  )
)
const columns = computed(() =>
  stageColumns(shown.value.map((item) => ({ ...item, stage: item.card.stage })))
)
const empty = computed(() => shown.value.length === 0)

const drag = usePointerDrag<TaskCard>((card, key) => {
  const stage = key.split('|')[0] ?? ''
  if (!(STAGES as readonly string[]).includes(stage)) return
  const item = board.cards.value.find((candidate) => candidate.card.id === card.id)
  if (item?.writable) board.move(card, stage as Stage)
})

/** The space a task made here goes to: the project chosen's, else this device's. */
const space = computed<SpaceId>(() => {
  if (current.value === ALL_PROJECTS) return DEVICE_SPACE
  for (const candidate of work.snapshot.value.spaces.values()) {
    if (candidate.projectId && cloudProject(candidate.projectId) === current.value)
      return candidate.id
  }
  return DEVICE_SPACE
})
const people = computed(() =>
  taskPeople({
    me: work.actor.user,
    myName: tasks.value.you,
    members: files.members.value,
    tasks: [...work.snapshot.value.tasks.values()].filter((task) => task.space === space.value)
  })
)
const creating = ref(false)
const draft = shallowRef<TaskDraft | null>(null)

function startCreate(stage: Stage) {
  draft.value = { status: STAGE_STATUS[stage] }
  creating.value = true
}

async function create(input: TaskCreateInput) {
  await board.create({ space: space.value, ...input })
}
</script>

<template>
  <section :class="page.root()" :aria-label="t.board" data-test-id="home-board">
    <header :class="page.header()">
      <span :class="page.title()">{{ t.board }}</span>
      <div :class="page.space()" />
      <SegmentedControl
        v-model="view"
        required
        :label="t.boardView"
        :ui="{ root: ui.view(), item: ui.viewItem() }"
        :options="[
          { value: 'all', label: t.viewAllTasks },
          { value: 'file', label: t.viewByFile }
        ]"
        data-test-id="home-board-view"
      />
    </header>
    <section :class="ui.root()" :aria-label="t.taskBoardLabel">
      <BoardProjects
        v-model="boardTab"
        :projects="projects"
        :current="current"
        :limit="BOARD_PROJECT_TABS"
      />
      <div v-if="empty" :class="ui.empty()" data-test-id="home-board-empty">
        <AppButton
          variant="solid"
          size="md"
          data-test-id="home-board-new"
          @click="startCreate('backlog')"
        >
          {{ tasks.addTask }}
        </AppButton>
      </div>
      <BoardLanes
        v-else-if="view === 'file'"
        :items="shown"
        :files="files"
        :board="board"
        :drag="drag"
        @create="startCreate"
      />
      <div v-else :class="ui.scroll()">
        <div :class="ui.board()">
          <BoardColumn
            v-for="stage in STAGES"
            :key="stage"
            :stage="stage"
            :items="columns[stage]"
            :files="files"
            :board="board"
            :drag="drag"
            @create="startCreate"
          />
        </div>
      </div>
    </section>
    <TasksCreateDialog
      v-model:open="creating"
      :draft="draft"
      :people="people"
      :me="work.actor.user"
      :create="create"
    />
    <BoardTaskDetail v-model="detail" :people="people" :focus-card="board.focusCard" />
  </section>
</template>
