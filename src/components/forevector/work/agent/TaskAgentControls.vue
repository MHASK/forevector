<script setup lang="ts">
import { useNow } from '@vueuse/core'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemIndicator,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, shallowRef } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import {
  AGENT_RUNS_PER_REVIEWER,
  runReviewer,
  waitsForReviewer
} from '@/app/forevector/versions/agents/capacity'
import {
  DIRECTION_AXES,
  DIRECTIONS_MAX,
  type DirectionsAxis
} from '@/app/forevector/versions/agents/directions'
import {
  AGENT_MODES,
  projectAgentMode,
  runMode,
  setProjectAgentMode,
  type AgentMode
} from '@/app/forevector/versions/agents/mode'
import { suggestSessionOf } from '@/app/forevector/versions/agents/suggest/app'
import { showRunConversation } from '@/app/forevector/work/agent/home-chat'
import {
  acceptRun,
  canUndoRun,
  revertBranchRunOf,
  sendBackRun,
  startAgentDirections,
  startAgentSplit,
  takeOverRun
} from '@/app/forevector/work/agent/review'
import { runControls, runFact, runsHere } from '@/app/forevector/work/agent/run-state'
import {
  canRevertRun,
  currentRunAgent,
  passAgentRun,
  revertRun,
  runWaiting,
  startAgentRun,
  steerAgentRun,
  stopAgentRun,
  takeAgentRun,
  watchAgentRun
} from '@/app/forevector/work/agent/runs'
import type { TaskId } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'
import { openSettingsDialog } from '@/app/settings/dialog'
import { toast } from '@/app/shell/ui'
import LiveRunLog from '@/components/forevector/versions/agents/LiveRunLog.vue'
import SuggestionList from '@/components/forevector/versions/agents/SuggestionList.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppTextarea from '@/components/ui/input/AppTextarea.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import { taskAgentTheme } from '@/theme/forevector/work/agent'

/**
 * Forevector: a task's agent run, in the Agent run section of its detail. Start in agent is
 * Aura's `StartInAgentButton` (aura-shell `components/tasks/StartInAgentButton.tsx`:162-245)
 * without its vendor icons and running sessions: a small solid button with the bot glyph and a
 * chevron, opening "Start this task in…" over the agents this person can hand it to. Then the
 * run's state and step, its runner's controls (Stop, Pass it on, Watch, Open conversation), Take it
 * for a teammate once the runner left, and the review of a finished run (Accept, Send back, Take
 * over, Revert run).
 *
 * Forevector versions: the menu also picks how the agent edits (Live, Suggestions, Own copy; the
 * project's default ticked) and offers directions, sibling tasks each with its own Review; a Live
 * run says how many layers it changed, with Undo; a Suggest run lists its suggestions; an Own-copy
 * run says how many screens it changed, with Review opening its branch's Review screen in place of
 * Accept and Revert run closing the branch. A run past its reviewer's cap says why it waits.
 */
const { taskId } = defineProps<{ taskId: TaskId }>()

const t = useMessages('work/agent')
const common = useMessages('common')
const styles = tv(taskAgentTheme)()
const menu = useMenuUI({ content: 'min-w-60', item: 'justify-start gap-1' })
const work = useWorkStore()
const now = useNow({ interval: 15_000 })

const task = computed(() => work.snapshot.value.tasks.get(taskId) ?? null)
const run = computed(() => task.value?.run ?? null)
const mine = computed(() => (task.value ? runsHere(task.value, work.actor) : false))
const controls = computed(() =>
  task.value ? runControls(task.value, work.actor, now.value.getTime()) : null
)
const fact = computed(() => (run.value ? t.value[runFact(run.value, mine.value)] : null))
const agent = computed(() => currentRunAgent())
const revertible = computed(() => canRevertRun(taskId))

const mode = computed(() => runMode(run.value))
const pickedMode = shallowRef<AgentMode>('live')
const MODE_TEXT: Record<
  AgentMode,
  ['modeLive' | 'modeSuggest' | 'modeCopy', 'modeLiveHint' | 'modeSuggestHint' | 'modeCopyHint']
> = {
  live: ['modeLive', 'modeLiveHint'],
  suggest: ['modeSuggest', 'modeSuggestHint'],
  copy: ['modeCopy', 'modeCopyHint']
}
function menuOpened(open: boolean) {
  if (open && task.value) pickedMode.value = projectAgentMode(task.value.space)
}
function pickMode(value: unknown) {
  if (typeof value !== 'string' || !task.value) return
  const picked = AGENT_MODES.find((entry) => entry === value)
  if (!picked) return
  pickedMode.value = picked
  setProjectAgentMode(task.value.space, picked)
}

/** A queued run waits for its reviewer, who has too many agent runs open. */
const waiting = computed(() => {
  const current = task.value
  if (!current || current.run?.state !== 'queued') return null
  if (!waitsForReviewer(work.snapshot.value, current)) return null
  const count = AGENT_RUNS_PER_REVIEWER
  return runReviewer(current) === work.actor.user
    ? t.value.waitsForYou({ count })
    : t.value.waitsForReviewer({ count })
})

const suggestions = computed(() => suggestSessionOf(taskId) ?? null)
const undoable = computed(() => canUndoRun(taskId))
const packet = computed(() => run.value?.packet ?? null)

const writingNote = shallowRef(false)
const note = shallowRef('')
const busy = shallowRef(false)

async function act(action: () => Promise<unknown> | unknown) {
  if (busy.value) return
  busy.value = true
  try {
    await action()
  } catch (error) {
    toast.error(errorMessage(error))
  } finally {
    busy.value = false
  }
}

function start() {
  void act(() => startAgentRun(taskId, { mode: pickedMode.value }))
}

function retry() {
  void act(() => startAgentRun(taskId, { mode: mode.value }))
}

const AXIS_LABEL = {
  layout: 'axisLayout',
  style: 'axisStyle',
  creative: 'axisCreative',
  copy: 'axisCopy'
} as const

function startDirections(axis: DirectionsAxis) {
  void act(() => startAgentDirections(taskId, DIRECTIONS_MAX, axis))
}

function startSplit() {
  void act(() => startAgentSplit(taskId, pickedMode.value))
}

const steering = computed(() => mine.value && run.value?.state === 'running')
const steer = shallowRef('')
const steerWaiting = computed(() => runWaiting(taskId))

function sendSteer(event: KeyboardEvent) {
  if (event.isComposing || event.shiftKey) return
  event.preventDefault()
  if (steerAgentRun(taskId, steer.value, event.altKey ? 'follow-up' : 'steer')) steer.value = ''
}

function revertCopy() {
  void act(() => revertBranchRunOf(taskId))
}

function take() {
  void act(async () => {
    if ((await takeAgentRun(taskId)) === 'lost') toast.error(t.value.runTakenFirst)
  })
}

function revert() {
  if (!revertRun(taskId)) toast.error(t.value.runRevertGone)
}

function sendBack() {
  const text = note.value.trim()
  if (!text) return
  void act(async () => {
    await sendBackRun(taskId, text)
    note.value = ''
    writingNote.value = false
  })
}
</script>

<template>
  <div v-if="task && controls" :class="styles.root()" data-test-id="task-agent-controls">
    <div v-if="run && fact" :class="styles.fact()" data-test-id="task-agent-state">
      <span :class="run.state === 'needs-approval' && mine ? styles.needsYou() : styles.state()">
        {{ fact }}
      </span>
      <span v-if="run.step" :class="styles.step()">· {{ run.step }}</span>
      <span v-else-if="task.agent" :class="styles.step()">
        · {{ task.agent.label }} · {{ mine ? t.runHere : t.runElsewhere }}
      </span>
    </div>

    <template v-if="run && !controls.stop && (run.summary || run.changes.length)">
      <p v-if="run.summary" :class="styles.summary()" data-test-id="task-agent-summary">
        {{ run.summary }}
      </p>
      <div v-if="run.changes.length && mode === 'copy'" :class="styles.changes()">
        <span v-for="change in run.changes" :key="change.id" :class="styles.change()">
          {{ change.label }}
        </span>
      </div>
      <p v-if="packet" :class="styles.step()" data-test-id="task-agent-packet">
        {{ t.packetFrames(packet.frames.length + packet.moreFrames) }}
      </p>
    </template>

    <p v-if="waiting" :class="styles.step()" data-test-id="task-agent-waits">{{ waiting }}</p>

    <LiveRunLog
      v-if="mine && mode === 'live'"
      :task-id="taskId"
      :agent="task.agent?.label ?? t.agent"
    />
    <SuggestionList v-if="suggestions" :session="suggestions" />

    <div v-if="steering" :class="styles.note()">
      <AppTextarea
        v-model="steer"
        :rows="1"
        :placeholder="t.steerPlaceholder"
        data-test-id="task-agent-steer"
        @keydown.enter="sendSteer"
      />
      <p v-if="steerWaiting" :class="styles.step()" data-test-id="task-agent-steer-waiting">
        {{ t.steerWaiting({ text: steerWaiting }) }}
      </p>
    </div>

    <div v-if="writingNote" :class="styles.note()">
      <AppTextarea v-model="note" :rows="3" :placeholder="t.sendBackPlaceholder" />
      <div :class="styles.noteActions()">
        <AppButton variant="ghost" size="xs" @click="writingNote = false">
          {{ common.cancel }}
        </AppButton>
        <AppButton
          variant="solid"
          color="primary"
          size="xs"
          data-test-id="task-agent-send-back-confirm"
          :disabled="!note.trim() || busy"
          @click="sendBack"
        >
          {{ t.sendBack }}
        </AppButton>
      </div>
    </div>

    <div v-else :class="styles.actions()">
      <AppDropdownMenuRoot v-if="controls.start" @update:open="menuOpened">
        <DropdownMenuTrigger as-child>
          <AppButton
            variant="solid"
            color="primary"
            size="xs"
            data-test-id="task-agent-start"
            :disabled="busy"
          >
            <icon-lucide-bot :class="styles.menuIcon()" />
            {{ t.startInAgent }}
            <icon-lucide-chevron-down :class="styles.menuChevron()" />
          </AppButton>
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent align="end" :side-offset="4" :class="menu.content">
            <DropdownMenuLabel :class="menu.label">{{ t.startTaskIn }}</DropdownMenuLabel>
            <DropdownMenuSeparator :class="menu.separator" />
            <DropdownMenuItem
              v-if="agent"
              :class="menu.item"
              data-test-id="task-agent-start-agent"
              @select="start"
            >
              <span :class="styles.agentItem()">
                <icon-lucide-bot :class="menu.icon" />
                <span :class="styles.agentName()">{{ agent.label }}</span>
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem v-else :class="menu.item" @select="openSettingsDialog('ai')">
              {{ t.setUpModel }}
            </DropdownMenuItem>
            <template v-if="agent">
              <DropdownMenuSeparator :class="menu.separator" />
              <DropdownMenuLabel :class="menu.label">{{ t.modeTitle }}</DropdownMenuLabel>
              <DropdownMenuRadioGroup :model-value="pickedMode" @update:model-value="pickMode">
                <DropdownMenuRadioItem
                  v-for="entry in AGENT_MODES"
                  :key="entry"
                  :value="entry"
                  :class="menu.item"
                  v-test-id="`task-agent-mode-${entry}`"
                  @select.prevent
                >
                  <span :class="styles.modeCheck()">
                    <DropdownMenuItemIndicator
                      ><icon-lucide-check class="size-3.5"
                    /></DropdownMenuItemIndicator>
                  </span>
                  <span :class="styles.modeText()">
                    <span>{{ t[MODE_TEXT[entry][0]] }}</span>
                    <span :class="styles.modeHint()">{{ t[MODE_TEXT[entry][1]] }}</span>
                  </span>
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator :class="menu.separator" />
              <DropdownMenuSub>
                <DropdownMenuSubTrigger
                  :class="menu.subTrigger"
                  data-test-id="task-agent-directions"
                  :disabled="!task.target"
                >
                  <icon-lucide-git-fork :class="menu.icon" />
                  {{ t.startDirections }}
                  <icon-lucide-chevron-right data-direction="reading" :class="menu.icon" />
                </DropdownMenuSubTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuSubContent :side-offset="4" :class="menu.content">
                    <DropdownMenuItem
                      :class="menu.item"
                      data-test-id="task-agent-directions-mixed"
                      @select="startDirections('mixed')"
                    >
                      {{ t.directionsMixed }}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator :class="menu.separator" />
                    <DropdownMenuItem
                      v-for="axis in DIRECTION_AXES"
                      :key="axis"
                      :class="menu.item"
                      v-test-id="`task-agent-directions-${axis}`"
                      @select="startDirections(axis)"
                    >
                      {{ t[AXIS_LABEL[axis]] }}
                    </DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuPortal>
              </DropdownMenuSub>
              <DropdownMenuItem
                :class="menu.item"
                data-test-id="task-agent-split"
                :disabled="!task.target"
                @select="startSplit"
              >
                <icon-lucide-layout-grid :class="menu.icon" />
                {{ t.startSplit }}
              </DropdownMenuItem>
            </template>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </AppDropdownMenuRoot>

      <AppButton
        v-if="controls.take"
        size="xs"
        variant="outline"
        data-test-id="task-agent-take"
        :disabled="busy"
        @click="take"
      >
        {{ t.takeIt }}
      </AppButton>
      <AppButton
        v-if="controls.watch"
        size="xs"
        data-test-id="task-agent-watch"
        @click="watchAgentRun(taskId)"
      >
        <icon-lucide-eye />
        {{ t.watch }}
      </AppButton>
      <AppButton
        v-if="controls.conversation"
        size="xs"
        data-test-id="task-agent-conversation"
        @click="showRunConversation(taskId)"
      >
        <icon-lucide-message-square />
        {{ t.openConversation }}
      </AppButton>
      <AppButton
        v-if="controls.pass"
        size="xs"
        data-test-id="task-agent-pass"
        :disabled="busy"
        @click="act(() => passAgentRun(taskId))"
      >
        {{ t.passItOn }}
      </AppButton>
      <AppButton
        v-if="controls.stop"
        size="xs"
        data-test-id="task-agent-stop"
        :disabled="busy"
        @click="act(() => stopAgentRun(taskId))"
      >
        <icon-lucide-square />
        {{ t.stopRun }}
      </AppButton>

      <template v-if="controls.review">
        <AppButton
          size="xs"
          variant="solid"
          color="primary"
          data-test-id="task-agent-accept"
          :disabled="busy"
          @click="act(() => acceptRun(taskId))"
        >
          <icon-lucide-check />
          {{ mode === 'copy' ? t.review : t.accept }}
        </AppButton>
        <AppButton
          size="xs"
          variant="outline"
          data-test-id="task-agent-send-back"
          :disabled="busy"
          @click="writingNote = true"
        >
          {{ t.sendBack }}
        </AppButton>
        <AppButton
          v-if="mode === 'copy' && undoable"
          size="xs"
          data-test-id="task-agent-revert"
          :disabled="busy"
          @click="revertCopy"
        >
          <icon-lucide-undo-2 />
          {{ t.revertRun }}
        </AppButton>
        <AppButton
          v-else-if="revertible"
          size="xs"
          data-test-id="task-agent-revert"
          @click="revert"
        >
          <icon-lucide-undo-2 />
          {{ t.revertRun }}
        </AppButton>
      </template>
      <AppButton
        v-if="controls.retry"
        size="xs"
        variant="outline"
        data-test-id="task-agent-retry"
        :disabled="busy || !agent"
        @click="retry"
      >
        <icon-lucide-rotate-ccw />
        {{ t.retryRun }}
      </AppButton>
      <AppButton
        v-if="controls.takeOver"
        size="xs"
        data-test-id="task-agent-take-over"
        :disabled="busy"
        @click="act(() => takeOverRun(taskId))"
      >
        {{ t.takeOver }}
      </AppButton>
    </div>
  </div>
</template>
