<script setup lang="ts">
import { useClipboard } from '@vueuse/core'
import { compact } from 'es-toolkit'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'

import { formatShortcut } from '@open-pencil/vue/editor/commands'
import { useLocale, useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { openTaskTarget, targetLinks } from '@/app/forevector/work/tasks/view/open'
import { peopleOf, type TaskPerson } from '@/app/forevector/work/tasks/view/people'
import { formatAgo } from '@/app/forevector/work/tasks/view/text'
import type { Space, Task, TaskEvent, TaskPatch, TaskTarget } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'
import { writeTauriClipboardText } from '@/app/tauri/clipboard'
import { isTauri } from '@/app/tauri/env'
import TaskAgentControls from '@/components/forevector/work/agent/TaskAgentControls.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppTextarea from '@/components/ui/input/AppTextarea.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import detailTheme from '@/theme/forevector/work/tasks/detail'

import { useTaskNames } from './names'
import TasksDetailBranch from './TasksDetailBranch.vue'
import TasksDetailProperties from './TasksDetailProperties.vue'
import TasksStatusMenu from './TasksStatusMenu.vue'

/**
 * Forevector: a task's detail, laid over the Tasks tab: Aura's `TaskDetailPane` drawn `embedded`
 * (aura-shell `components/tasks/TaskDetailPane.tsx:259-383`, `components/FullscreenOverlay.tsx`,
 * `components/ui/tasks-detail.tsx`). The bar carries the Esc chip and More actions (Archive task,
 * where Aura has Delete); the reading column has the title, edited in place, the meta line, the
 * description (`TaskDescriptionCard.tsx`), where the task points, the branch it owns
 * (`TasksDetailBranch`), its agent run and its activity
 * (`TaskActivityTimeline.tsx`); the properties sit beside it, or under it in a narrow panel.
 * Escape closes it while focus is in it, and focus goes back to where it was.
 */
const { task, taskId, people, space, now } = defineProps<{
  task: Task | undefined
  taskId: string
  people: readonly TaskPerson[]
  space: Space | undefined
  now: number
}>()
const emit = defineEmits<{ close: [] }>()

const t = useMessages('work/tasks')
const { locale } = useLocale()
const names = useTaskNames()
const work = useWorkStore()
const ui = tv(detailTheme)()
const menuUI = useMenuUI()
const frame = useTemplateRef<HTMLDivElement>('frame')
const { copy } = useClipboard({ legacy: true })
// The key as this platform prints it on a key cap: Esc.
const escKey = formatShortcut('Escape') ?? ''

let returnFocus: Element | null = null
onMounted(() => {
  returnFocus = document.activeElement
  frame.value?.focus({ preventScroll: true })
})
onBeforeUnmount(() => {
  if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus()
})

function keydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented) return
  event.preventDefault()
  emit('close')
}

function patch(next: TaskPatch) {
  void work.updateTask(taskId, next)
}

async function archive() {
  await work.setTasksArchived([taskId], true)
  emit('close')
}

// The subject line: kept as typed until it leaves the field, put back on Escape.
const title = ref(task?.title ?? '')
watch(
  () => [taskId, task?.title] as const,
  () => {
    title.value = task?.title ?? ''
  }
)
function commitTitle() {
  const next = title.value.trim()
  if (task && next && next !== task.title) patch({ title: next })
  else title.value = task?.title ?? ''
}
function titleKey(event: KeyboardEvent) {
  const field = event.currentTarget as HTMLTextAreaElement
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    field.blur()
  } else if (event.key === 'Escape') {
    title.value = task?.title ?? ''
    field.blur()
  }
}

// The description: read until Edit or a click, then a field with Cancel and Save.
const editing = ref(false)
const draft = ref(task?.description ?? '')
const descriptionField = useTemplateRef<{ $el: HTMLTextAreaElement }>('descriptionField')
watch(
  editing,
  (shown) => {
    if (shown) descriptionField.value?.$el.focus()
  },
  { flush: 'post' }
)
watch(
  () => [taskId, task?.description] as const,
  () => {
    draft.value = task?.description ?? ''
    editing.value = false
  }
)
const dirty = computed(() => draft.value.trim() !== (task?.description ?? '').trim())
function saveDescription() {
  if (dirty.value) patch({ description: draft.value })
  editing.value = false
}
function cancelDescription() {
  draft.value = task?.description ?? ''
  editing.value = false
}

async function copyHandle() {
  if (!task) return
  if (isTauri()) await writeTauriClipboardText(task.handle)
  else await copy(task.handle)
}

const owners = computed(() =>
  task?.assignees.length
    ? peopleOf(task.assignees, people)
        .map((person) => person.name)
        .join(', ')
    : t.value.unassigned
)

// Where it points: the file, then its page and frame, each opening as far as itself.
const links = computed(() => (task?.target ? targetLinks(task.target) : []))
const levelName = computed(() => ({
  file: t.value.targetFile,
  page: t.value.targetPage,
  node: t.value.targetFrame
}))
const notFound = ref(false)
async function openTarget(target: TaskTarget) {
  notFound.value = !(await openTaskTarget(target))
}

// The agent run, as the task records it for every member.
const run = computed(() => task?.run ?? null)
function openChange(change: { id: string; kind: 'page' | 'node'; pageId?: string; label: string }) {
  if (!task?.target) return
  void openTarget({
    fileKey: task.target.fileKey,
    pageId: change.kind === 'page' ? change.id : change.pageId,
    nodeId: change.kind === 'node' ? change.id : undefined,
    label: change.label
  })
}

// The activity, newest first, as Aura's timeline reads it.
function personName(id: string): string {
  return peopleOf([id], people)[0]?.name ?? id
}
function namesOf(ids: readonly string[]): string {
  return ids.map(personName).join(', ')
}
function summary(event: TaskEvent): string {
  const m = t.value
  switch (event.kind) {
    case 'created':
      return m.evCreated
    case 'status':
      return m.evStatus({
        from: names.status.value[event.from],
        to: names.status.value[event.to]
      })
    case 'priority':
      return m.evPriority({
        from: names.priority.value[event.from],
        to: names.priority.value[event.to]
      })
    case 'assignees':
      return compact([
        event.added.length ? m.evAssigned({ names: namesOf(event.added) }) : '',
        event.removed.length ? m.evUnassigned({ names: namesOf(event.removed) }) : ''
      ]).join(', ')
    case 'target':
      return event.label ? m.evTarget({ name: event.label }) : m.evTargetCleared
    case 'agent':
      return event.agent ? m.evAgent({ name: event.agent }) : m.evAgentRemoved
    case 'taken':
      return m.evTaken({ name: personName(event.from) })
    case 'run':
      return m.evRun({ state: names.run.value[event.state] })
    case 'archived':
      return event.archived ? m.evArchived : m.evRestored
  }
}
const ACTIVITY_SHOWN = 25
const activity = computed(() => {
  if (!task) return []
  const events = task.activity.slice(-ACTIVITY_SHOWN).toReversed()
  if (events.length === 0)
    return [
      { id: 'updated', title: t.value.updatedEvent, at: task.updatedAt },
      { id: 'created', title: t.value.createdEvent, at: task.createdAt }
    ]
  return events.map((event, index) => ({
    id: `${event.at}-${index}`,
    title: `${personName(event.by)} ${summary(event)}`,
    at: event.at
  }))
})
</script>

<template>
  <div ref="frame" :class="ui.frame()" tabindex="-1" data-test-id="tasks-detail" @keydown="keydown">
    <header :class="ui.header()">
      <div :class="ui.leading()">
        <AppButton
          variant="ghost"
          size="sm"
          :class="ui.close()"
          :aria-label="t.close({ key: escKey })"
          data-test-id="tasks-detail-close"
          @click="emit('close')"
        >
          <icon-lucide-x />
          <kbd :class="ui.kbd()">{{ escKey }}</kbd>
        </AppButton>
      </div>
      <div :class="ui.spacer()" />
      <div v-if="task" :class="ui.actions()">
        <div :class="ui.toolbarActions()">
          <AppDropdownMenuRoot :modal="false">
            <DropdownMenuTrigger as-child>
              <IconButton :label="t.moreActions" data-test-id="tasks-detail-more">
                <icon-lucide-ellipsis />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent align="end" :side-offset="4" :class="menuUI.content">
                <DropdownMenuItem
                  :class="menuUI.item"
                  data-test-id="tasks-detail-archive"
                  @select="archive"
                >
                  {{ t.archiveTask }}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </AppDropdownMenuRoot>
        </div>
      </div>
    </header>
    <div :class="ui.body()">
      <div v-if="!task" :class="ui.missing()">{{ t.missingTask }}</div>
      <div v-else :class="ui.layout()">
        <div :class="ui.scroll()">
          <article :class="ui.main()">
            <header :class="ui.mainHeader()">
              <textarea
                v-model="title"
                :class="ui.title()"
                rows="1"
                :aria-label="t.taskTitle"
                :placeholder="t.untitledTask"
                data-test-id="tasks-detail-title"
                @blur="commitTitle"
                @keydown.stop="titleKey"
              />
            </header>
            <small :class="ui.meta()" data-test-id="tasks-detail-meta">
              <span :class="ui.metaPart()">
                <button
                  type="button"
                  :class="ui.handle()"
                  :aria-label="t.copyHandle({ handle: task.handle })"
                  @click="copyHandle"
                >
                  {{ task.handle }}
                </button>
              </span>
              <span :class="ui.metaPart()">
                <span aria-hidden="true"> · </span>
                <TasksStatusMenu :status="task.status" named :editable="false" />
              </span>
              <span :class="ui.metaPart()"><span aria-hidden="true"> · </span>{{ owners }}</span>
              <span :class="ui.metaPart()">
                <span aria-hidden="true"> · </span>
                {{ t.priorityOf({ priority: names.priority.value[task.priority] }) }}
              </span>
              <span :class="ui.metaPart()">
                <span aria-hidden="true"> · </span>
                {{ t.updatedAt({ time: formatAgo(task.updatedAt, now, locale, t.justNow) }) }}
              </span>
            </small>

            <section :class="ui.section()" :aria-label="t.description">
              <div :class="ui.sectionHead()">
                <h4 :class="ui.sectionTitle()">{{ t.description }}</h4>
                <div v-if="editing" :class="ui.toolbarActions()">
                  <AppButton variant="ghost" size="xs" @click="cancelDescription">
                    {{ t.cancel }}
                  </AppButton>
                  <AppButton variant="solid" size="xs" :disabled="!dirty" @click="saveDescription">
                    {{ t.save }}
                  </AppButton>
                </div>
                <AppButton v-else variant="ghost" size="xs" @click="editing = true">
                  {{ t.edit }}
                </AppButton>
              </div>
              <AppTextarea
                v-if="editing"
                ref="descriptionField"
                v-model="draft"
                :rows="8"
                :class="ui.descriptionEditor()"
                :aria-label="t.description"
                :placeholder="t.descriptionEditor"
                data-test-id="tasks-detail-description-editor"
                @keydown.stop.esc="cancelDescription"
                @keydown.enter.meta.prevent="saveDescription"
                @keydown.enter.ctrl.prevent="saveDescription"
              />
              <div
                v-else-if="task.description.trim()"
                :class="ui.description()"
                data-test-id="tasks-detail-description"
                @click="editing = true"
              >
                {{ task.description }}
              </div>
              <AppButton
                v-else
                variant="ghost"
                size="xs"
                :class="ui.addDescription()"
                @click="editing = true"
              >
                <template #leading><icon-lucide-plus /></template>
                {{ t.addDescription }}
              </AppButton>
            </section>

            <section v-if="links.length" :class="ui.section()" :aria-label="t.target">
              <div :class="ui.sectionHead()">
                <h4 :class="ui.sectionTitle()">{{ t.target }}</h4>
              </div>
              <button
                v-for="link in links"
                :key="link.level"
                v-test-id="`tasks-detail-target-${link.level}`"
                type="button"
                :class="ui.link()"
                @click="openTarget(link.target)"
              >
                <span :class="ui.linkLabel()">
                  <icon-lucide-frame v-if="link.level === 'node'" aria-hidden="true" />
                  <icon-lucide-file-text v-else-if="link.level === 'page'" aria-hidden="true" />
                  <icon-lucide-file v-else aria-hidden="true" />
                  <span>{{ link.label ?? levelName[link.level] }}</span>
                </span>
                <span :class="ui.linkEnd()">
                  <span :class="ui.linkHint()">{{ levelName[link.level] }}</span>
                  <icon-lucide-chevron-right data-direction="reading" aria-hidden="true" />
                </span>
              </button>
              <p v-if="notFound" :class="ui.note()" role="status">{{ t.fileNotFound }}</p>
            </section>

            <TasksDetailBranch
              :task="task"
              :people="people"
              :writable="space !== undefined && space.role !== 'viewer'"
            />

            <section :class="ui.section()" :aria-label="t.agentRun" data-test-id="tasks-detail-run">
              <div :class="ui.sectionHead()">
                <h4 :class="ui.sectionTitle()">{{ t.agentRun }}</h4>
              </div>
              <!-- Forevector: the run's state, step, summary and Take it are the agent controls' own, below. -->
              <template v-if="run?.changes.length">
                <div :class="ui.sectionHead()">
                  <h4 :class="ui.sectionTitle()">
                    {{ t.runChanges }}
                    <span :class="ui.count()">{{ run.changes.length }}</span>
                  </h4>
                </div>
                <button
                  v-for="change in run.changes"
                  :key="`${change.kind}:${change.id}`"
                  type="button"
                  :class="ui.link()"
                  :disabled="!task.target"
                  @click="openChange(change)"
                >
                  <span :class="ui.linkLabel()">
                    <icon-lucide-frame v-if="change.kind === 'node'" aria-hidden="true" />
                    <icon-lucide-file-text v-else aria-hidden="true" />
                    <span>{{ change.label }}</span>
                  </span>
                  <span :class="ui.linkEnd()">
                    <icon-lucide-chevron-right data-direction="reading" aria-hidden="true" />
                  </span>
                </button>
              </template>
              <TaskAgentControls :task-id="taskId" />
            </section>

            <section :class="ui.section()" :aria-label="t.activity">
              <div :class="ui.sectionHead()">
                <h4 :class="ui.sectionTitle()">
                  {{ t.activity }}
                  <span v-if="task.activity.length" :class="ui.count()">
                    {{ Math.min(task.activity.length, ACTIVITY_SHOWN) }}
                  </span>
                </h4>
              </div>
              <ol :class="ui.timeline()" data-test-id="tasks-detail-activity">
                <li
                  v-for="(entry, index) in activity"
                  :key="entry.id"
                  :class="ui.event()"
                  :data-tone="index === 0 && task.activity.length ? 'active' : 'neutral'"
                >
                  <span :class="ui.marker()" aria-hidden="true" />
                  <div>
                    <strong :class="ui.eventTitle()">{{ entry.title }}</strong>
                    <div :class="ui.eventDetail()">
                      {{ formatAgo(entry.at, now, locale, t.justNow) }}
                    </div>
                  </div>
                </li>
              </ol>
            </section>
          </article>
        </div>
        <aside :class="ui.aside()" :aria-label="t.taskProperties">
          <TasksDetailProperties :task="task" :people="people" :space="space" @patch="patch" />
        </aside>
      </div>
    </div>
  </div>
</template>
