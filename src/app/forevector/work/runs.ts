import * as Y from 'yjs'

/**
 * Forevector: a task's agent run in the synced work store: starting one, its progress and
 * heartbeat, passing it on, and taking it when its runner left (plan section 6, step 2). The
 * first teammate to take it wins: by the server's compare-and-set when it answers, else by a
 * short contest between peers (`./claims.ts`).
 */
import { sleep } from '@open-pencil/std/timing'

import { claimBase, claimWinner, writeClaim } from './claims'
import type { Held } from './held'
import { CLAIM_SETTLE_MS, RUN_SUMMARY_MAX, runTakeable } from './model'
import type { TaskFields } from './space/doc'
import { WorkServerRefusedError, type WorkLink } from './sync/link'
import type {
  AgentRun,
  RunAgent,
  RunPatch,
  Stamp,
  TakeOutcome,
  TaskEvent,
  TaskId,
  TaskRecord,
  WorkActor,
  WorkStore
} from './types'

/** What run writes need of the store. */
export interface RunWrites {
  readonly now: () => number
  readonly actor: () => WorkActor
  readonly stamp: () => Stamp
  readonly link: WorkLink | null
  readonly claimSettleMs?: number
  /** A task this person may change, and the space holding it. */
  readonly task: (id: TaskId) => { space: Held; record: TaskRecord }
  readonly writeTask: (space: Held, id: TaskId, fields: TaskFields, events?: TaskEvent[]) => void
  readonly writeClaim: (space: Held, write: () => void) => void
}

type RunMethods = Pick<WorkStore, 'startRun' | 'updateRun' | 'heartbeat' | 'passRun' | 'takeRun'>

export function runWrites(writes: RunWrites): RunMethods {
  const { now, actor, stamp, link, writeTask } = writes
  const settleMs = writes.claimSettleMs ?? CLAIM_SETTLE_MS

  function runOf(id: TaskId): { space: Held; record: TaskRecord; run: AgentRun } {
    const { space, record } = writes.task(id)
    if (!record.run) throw new Error(`Task ${id} has no run`)
    return { space, record, run: record.run }
  }

  /** Settles a take between peers: every copy picks the same claim once all have arrived. */
  async function contest(space: Held, id: TaskId, run: AgentRun): Promise<TakeOutcome> {
    const { user, device } = actor()
    const base = claimBase(run)
    const at = now()
    writes.writeClaim(space, () =>
      writeClaim(space.docs.roots, { task: id, run: run.id, base, user, device, at })
    )
    // The device space has no other copy to hear from.
    if (space.project) await sleep(settleMs)
    const winner = claimWinner(space.docs.roots, { task: id, run: run.id, base })
    if (winner?.user !== user || winner.device !== device) return 'lost'
    const current = space.tasks.get(id)
    if (!current?.run || !current.agent || current.run.id !== run.id) return 'lost'
    // Someone took it through the server while this contest ran.
    if (claimBase(current.run) !== base) return 'lost'
    const takenAt = now()
    writeTask(
      space,
      id,
      {
        agent: { ...current.agent, runnerUser: user, runnerDevice: device },
        run: { ...current.run, claim: { user, device, at }, passed: null, heartbeatAt: takenAt }
      },
      [{ kind: 'taken', from: current.agent.runnerUser, by: user, at: takenAt }]
    )
    return 'taken'
  }

  /** Takes a run through the server's compare-and-set; null when the server is out of reach. */
  async function claimOnServer(space: Held, id: TaskId, run: AgentRun) {
    const { project, server } = space
    if (!link || !project || !server || server.state() === 'unreachable') return null
    try {
      const answer = await link.claim(project.serverId, project.projectId, id, {
        runId: run.id,
        device: actor().device,
        expected: run.claim,
        stateVector: Y.encodeStateVector(space.docs.roots.doc)
      })
      server.apply(answer.update)
      return answer.won ? 'taken' : 'lost'
    } catch (error) {
      if (error instanceof WorkServerRefusedError) throw error
      return null
    }
  }

  return {
    async startRun(id: TaskId, agent: RunAgent, note?: string) {
      const { space, record } = writes.task(id)
      const at = stamp()
      const run: AgentRun = {
        id: crypto.randomUUID(),
        state: 'queued',
        step: null,
        summary: null,
        note: note ?? null,
        changes: [],
        startedAt: at.at,
        endedAt: null,
        versionId: null,
        heartbeatAt: at.at,
        claim: null,
        passed: null
      }
      const events: TaskEvent[] = []
      if (record.status !== 'in_progress') {
        events.push({ kind: 'status', from: record.status, to: 'in_progress', ...at })
      }
      events.push({ kind: 'agent', agent: agent.label, ...at })
      const { user, device } = actor()
      const runner = { runnerUser: user, runnerDevice: device }
      writeTask(space, id, { status: 'in_progress', agent: { ...agent, ...runner }, run }, events)
      return run
    },

    async updateRun(id: TaskId, patch: RunPatch) {
      const { space, run } = runOf(id)
      const events: TaskEvent[] = []
      if (patch.state && patch.state !== run.state) {
        events.push({ kind: 'run', state: patch.state, ...stamp() })
      }
      const next: AgentRun = { ...run, ...patch }
      if (patch.summary) next.summary = patch.summary.slice(0, RUN_SUMMARY_MAX)
      writeTask(space, id, { run: next }, events)
    },

    async heartbeat(id: TaskId) {
      const { space, run } = runOf(id)
      writeTask(space, id, { run: { ...run, heartbeatAt: now() } })
    },

    async passRun(id: TaskId) {
      const { space, run } = runOf(id)
      writeTask(space, id, { run: { ...run, passed: stamp() } })
    },

    async takeRun(id: TaskId) {
      const { space, record, run } = runOf(id)
      const { agent } = record
      if (!agent) throw new Error(`Task ${id} has no agent`)
      const { user, device } = actor()
      if (agent.runnerUser === user && agent.runnerDevice === device) return 'taken'
      if (!runTakeable(run, now())) return 'lost'
      return (await claimOnServer(space, id, run)) ?? (await contest(space, id, run))
    }
  }
}
