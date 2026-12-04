/**
 * Board tests' work: a memory work store on a clock, and tasks made the way the app makes them,
 * through the store's own writes (a task, its branch, edits, review rounds and verdicts).
 */
import { MINUTE_MS } from '@open-pencil/std/timing'
import { expectDefined } from '@open-pencil/test-support/assert'

import type { Branch } from '@/app/forevector/versions/types'
import { createMemoryWorkStore, DEVICE_SPACE_INFO } from '@/app/forevector/work/memory'
import { DEVICE_SPACE } from '@/app/forevector/work/model'
import type { Task, TaskTarget } from '@/app/forevector/work/types'

export const START = 1_700_000_000_000

export function clock(start = START) {
  let at = start
  return {
    now: () => at,
    advance(ms = MINUTE_MS) {
      at += ms
      return at
    }
  }
}

export type Clock = ReturnType<typeof clock>

/** A work store for Ana on her laptop, on this device's space, and its clock. */
export function work(time = clock()) {
  const store = createMemoryWorkStore({
    actor: { user: 'ana', device: 'ana-laptop' },
    spaces: [DEVICE_SPACE_INFO],
    now: time.now
  })
  return { store, time }
}

export type Work = ReturnType<typeof work>

export const ONBOARDING: TaskTarget = {
  fileKey: 'file:/Users/ana/Onboarding.fig',
  pageId: '0:1',
  label: 'Welcome'
}
export const PRICING: TaskTarget = { fileKey: 'file:/Users/ana/Pricing.fig', label: 'Pricing' }

/** A task as the Tasks tab makes one. */
export async function task(
  { store, time }: Work,
  title: string,
  target: TaskTarget | null = ONBOARDING
): Promise<Task> {
  time.advance()
  return store.createTask({ space: DEVICE_SPACE, title, target })
}

/** The task's branch, made as Start makes it, with a copy of main as its document. */
export async function started({ store, time }: Work, of: Task): Promise<Branch> {
  time.advance()
  const branch = await store.createBranch({
    taskId: of.id,
    fileKey: of.target?.fileKey ?? ONBOARDING.fileKey,
    docKey: `branch:${of.id}`,
    name: of.title.toLowerCase().replaceAll(' ', '-')
  })
  await store.updateTask(of.id, { status: 'in_progress' })
  return branch
}

/** An edit on the branch, as its tab stamps one, with the branch's live churn. */
export async function edited({ store, time }: Work, branch: Branch, added = 4, removed = 1) {
  time.advance()
  await store.updateBranch(branch.id, { edited: true, churn: { added, removed } })
}

/** "Request review": the next round, with its churn. */
export async function reviewAsked({ store, time }: Work, branch: Branch, note?: string) {
  time.advance()
  return store.requestReview(branch.id, {
    head: { key: `round:${branch.id}`, device: 'ana-laptop', at: time.now() },
    churn: branch.churn ?? { added: 4, removed: 1 },
    note
  })
}

/** A teammate's verdict on the latest round. */
export async function reviewed(
  { store, time }: Work,
  branch: Branch,
  verdict: 'approve' | 'changes' | 'comment',
  { by = 'bo', note }: { by?: string; note?: string } = {}
) {
  time.advance()
  return store.as({ user: by, device: `${by}-laptop` }).addReview(branch.id, { verdict, note })
}

/** The task and its branch as the store holds them now. */
export function current({ store }: Work, of: Task): { task: Task; branch: Branch | null } {
  const now = expectDefined(store.snapshot.value.tasks.get(of.id))
  const branch = now.branch ? (store.snapshot.value.branches?.get(now.branch) ?? null) : null
  return { task: now, branch }
}
