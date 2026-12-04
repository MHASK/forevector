/**
 * Forevector: an agent on a task's branch works on that branch's document only (the report's
 * Isolation gate). A run's chat is bound to its branch document already: the built-in chat's
 * design tools write to the editor they were made for, and an ACP agent's calls that name no
 * document go to its chat's. This keeps a call that names another document, main or another
 * branch, from reaching it: the run's store is pinned while the run goes, and an MCP session that
 * claimed a task (`outside.ts`) is pinned to its branch's document until it hands the task over.
 * The automation bridge asks `refuseOffBranch` before it runs any call of an agent.
 */
import type { BranchId } from '@/app/forevector/versions/types'
import type { TaskId } from '@/app/forevector/work/types'

/**
 * What an agent is pinned to: its task's branch, and the document it works in (the branch's, or
 * Suggest's hidden copy of it; the task's file when it could not be branched, with no branch).
 */
export interface BranchPin<Store extends object = object> {
  readonly taskId: TaskId
  readonly branchId: BranchId | null
  readonly store: Store
}

/**
 * Run stores: each agent run's branch document, while the run goes; several runs may edit one
 * document at once, as a shared file's main (`app/target.ts`), each pinned until it ends.
 */
const runStores = new WeakMap<object, BranchPin[]>()
/** MCP sessions that claimed a task, by session id. */
const sessions = new Map<string, BranchPin>()

export function pinRunStore<Store extends object>(pin: BranchPin<Store>): () => void {
  runStores.set(pin.store, [...(runStores.get(pin.store) ?? []), pin])
  return () => {
    const left = (runStores.get(pin.store) ?? []).filter((entry) => entry !== pin)
    if (left.length > 0) runStores.set(pin.store, left)
    else runStores.delete(pin.store)
  }
}

/** The run a store is the branch document of, while the run goes; the earliest of several. */
export function runPinOf(store: object): BranchPin | undefined {
  return runStores.get(store)?.[0]
}

export function pinSession(session: string, pin: BranchPin): void {
  sessions.set(session, pin)
}

export function unpinSession(session: string): void {
  sessions.delete(session)
}

/** What an MCP session is pinned to, if it claimed a task. */
export function sessionPin(session: string | undefined): BranchPin | undefined {
  return session === undefined ? undefined : sessions.get(session)
}

/** The sessions pinned to a branch, so closing it unpins them. */
export function sessionsOnBranch(branchId: BranchId): string[] {
  return [...sessions].filter(([, pin]) => pin.branchId === branchId).map(([session]) => session)
}

/** Why a call is refused: it names another document than the agent's branch. */
export const OFF_BRANCH =
  'You work on this task’s branch only. Leave document_id out, or pass the branch’s document_id from claim_task.'

/**
 * Null when an agent's call may go to `target`, else why not: an app chat's agent (`chatStore`,
 * the store its chat works on) whose chat is a run on a branch, or an MCP session pinned to a
 * branch, may reach only that branch's document.
 */
export function refuseOffBranch(
  caller: { chatStore?: object; session?: string },
  target: object
): string | null {
  const run = caller.chatStore ? runPinOf(caller.chatStore) : undefined
  if (run && run.store !== target) return OFF_BRANCH
  const claimed = sessionPin(caller.session)
  if (claimed && claimed.store !== target) return OFF_BRANCH
  return null
}
