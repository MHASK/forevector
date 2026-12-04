import { useNow } from '@vueuse/core'
import { computed, shallowRef } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'
import { MINUTE_MS } from '@open-pencil/std/timing'
import { useLocale, useMessages } from '@open-pencil/vue/i18n'

import { openCardWork, runNextAction } from '@/app/forevector/versions/board/actions'
import {
  STAGE_STATUS,
  taskCards,
  type CardSummary,
  type NextAction,
  type TaskCard
} from '@/app/forevector/versions/board/card'
import { cardProject } from '@/app/forevector/versions/board/projects'
import type { MergeBlock } from '@/app/forevector/versions/types'
import { fileLabelOf } from '@/app/forevector/work/tasks/view/open'
import { taskSummary } from '@/app/forevector/work/tasks/view/text'
import type { NewTask, Stage, TaskId } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'
import { projectsOf, type HomeProject } from '@/app/home/files/model'
import { DEVICE_PROJECT } from '@/app/home/files/sources'
import { ageLabel } from '@/app/home/files/time'
import type { HomeFiles, HomeListRow } from '@/app/home/files/use'
import { useNotificationMessages } from '@/app/i18n/notifications'
import { toast } from '@/app/shell/ui'

/** A card as the Board draws it: the task's card, its file's row and name, and its project. */
export interface BoardCard {
  readonly card: TaskCard
  /** The file's row on Home, for its preview on hover; null when Home does not list it. */
  readonly row: HomeListRow | null
  readonly fileName: string | null
  readonly project: HomeProject
  /** The page or frame it points at, else its branch's name. */
  readonly place: string | null
  readonly summary: string | null
  readonly time: string
  readonly datetime: string
  /** The person may change it: its space is not one they only view. */
  readonly writable: boolean
}

/**
 * Forevector: the Board's cards, Aura's `WorkspaceOverview` rows as its Dashboard reads them
 * (aura-shell `components/dashboard/WorkspacesDashboard.tsx`): every task not archived as a card
 * (`taskCards`), with its file, project, summary line and time put in words, and what a card
 * does: show its task's details, open, take its next step, move by hand, archive, and the + that
 * makes a task. A click or Enter shows the details over the window, as a card on Aura's Tasks
 * board does (aura-shell `components/TasksBoard.tsx:752-795`); a Shift-click opens the work, as
 * Aura's promotes a card to a tab of its own.
 */
export function useBoardCards(files: HomeFiles) {
  const work = useWorkStore()
  const t = useMessages('work/home')
  const tasks = useMessages('work/tasks')
  const fileMessages = useMessages('files')
  const teams = useMessages('cloud/teams')
  const notifications = useNotificationMessages()
  const { locale } = useLocale()
  const now = useNow({ interval: MINUTE_MS })

  const rowsByKey = computed(() => {
    const byKey = new Map<string, HomeListRow>()
    for (const row of files.rows.value) if (row.ref) byKey.set(row.ref.key, row)
    return byKey
  })
  const known = computed(() => projectsOf(files.rows.value))

  function personName(user: string): string {
    if (user === work.actor.user) return t.value.you
    return files.members.value.find((member) => member.id === user)?.name ?? t.value.teammate
  }

  function names(people: readonly string[]): string {
    return new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(people)
  }

  function summaryText(summary: CardSummary | null, card: TaskCard): string | null {
    const m = t.value
    if (!summary) return taskSummary(card.task.description) ?? null
    if (summary.kind === 'needs-you') return m.needsYou({ name: summary.agent })
    if (summary.kind === 'working') {
      // You first, so a list that starts with you reads as one.
      const me = summary.people.includes(work.actor.user)
      const others = summary.people.filter((user) => user !== work.actor.user).map(personName)
      const who = [...(me ? [m.you] : []), ...others, ...(summary.agent ? [summary.agent] : [])]
      if (who.length > 1) return m.areWorking({ names: names(who) })
      return me ? m.youAreWorking : m.isWorking({ name: who[0] ?? '' })
    }
    const name = summary.agent ?? personName(summary.by)
    if (summary.kind === 'note') return m.noteBy({ name, note: summary.text })
    if (summary.verdict === 'approve')
      return summary.note ? m.approvedNote({ name, note: summary.note }) : m.approved({ name })
    return summary.note
      ? m.changesAskedNote({ name, note: summary.note })
      : m.changesAsked({ name })
  }

  function fileNameOf(card: TaskCard, row: HomeListRow | undefined): string | null {
    if (row) return row.name
    if (!card.fileKey) return null
    const target = card.task.target
    const fileLevel = target && !target.pageId && target.fileKey === card.fileKey
    return fileLabelOf(card.fileKey) ?? (fileLevel ? target.label : null)
  }

  const cards = computed<BoardCard[]>(() => {
    const snapshot = work.snapshot.value
    const at = now.value.getTime()
    const drafts = { id: DEVICE_PROJECT, name: teams.value.drafts }
    return taskCards(snapshot, at).map((card) => {
      const row = card.fileKey ? rowsByKey.value.get(card.fileKey) : undefined
      const space = snapshot.spaces.get(card.task.space)
      const target = card.task.target
      return {
        card,
        row: row ?? null,
        fileName: fileNameOf(card, row),
        project: cardProject(row?.project, space, known.value, drafts),
        place: (target?.pageId ? target.label : null) ?? card.branch?.name ?? null,
        summary: summaryText(card.summary, card),
        time: ageLabel(card.at, at, locale.value, {
          justNow: fileMessages.value.justNow,
          prose: true
        }),
        datetime: new Date(card.at).toISOString(),
        writable: space !== undefined && space.role !== 'viewer'
      }
    })
  })

  function failed(error: unknown) {
    toast.error(notifications.value.operationFailed({ error: errorMessage(error) }))
  }

  const blockMessages = computed<Record<MergeBlock, string>>(() => ({
    'not-open': tasks.value.mergeBlockNotOpen,
    agent: tasks.value.mergeBlockAgent,
    'no-approval': tasks.value.mergeBlockNoApproval,
    'changes-requested': tasks.value.mergeBlockChanges,
    conflicts: tasks.value.mergeBlockConflicts
  }))

  /** Opens a card's file as Home does, when Home lists it. */
  function fileOpener(card: TaskCard) {
    const row = card.fileKey ? rowsByKey.value.get(card.fileKey) : undefined
    return row ? () => files.open(row) : undefined
  }

  async function act(card: TaskCard, action: NextAction) {
    try {
      const outcome = await runNextAction(card, action, work, fileOpener(card))
      if (outcome.done) return
      const reasons = outcome.blocks.map((block) => blockMessages.value[block])
      toast.error(reasons.length ? reasons.join(' ') : tasks.value.mergeRefused)
    } catch (error) {
      failed(error)
    }
  }

  async function open(card: TaskCard) {
    try {
      await openCardWork(card, fileOpener(card))
    } catch (error) {
      failed(error)
    }
  }

  /** The task whose details show over the window, if any. */
  const detail = shallowRef<TaskId | null>(null)

  function select(card: TaskCard, event?: MouseEvent | KeyboardEvent) {
    if (event?.shiftKey) void open(card)
    else detail.value = card.task.id
  }

  /** Puts focus back on a task's card, in whichever column it stands now. */
  function focusCard(taskId: TaskId): boolean {
    const card = document.querySelector<HTMLElement>(`[data-board-task="${CSS.escape(taskId)}"]`)
    card?.focus()
    return card !== null
  }

  /** Moves a card by hand: its task takes the column's status, until its branch next changes. */
  function move(card: TaskCard, stage: Stage) {
    const status = STAGE_STATUS[stage]
    if (card.stage === stage && card.task.status === status) return
    work.updateTask(card.task.id, { status }).catch(failed)
  }

  function archive(card: TaskCard) {
    work.setTasksArchived([card.task.id], true).catch(failed)
  }

  async function create(task: NewTask) {
    await work.createTask(task)
  }

  return { cards, act, open, select, detail, focusCard, move, archive, create, blockMessages }
}

export type BoardCards = ReturnType<typeof useBoardCards>
