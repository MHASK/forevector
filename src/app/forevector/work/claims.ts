/**
 * Forevector: taking a run its runner left while the team server is out of reach. Each claimer
 * writes a claim into the space and waits `CLAIM_SETTLE_MS` for its peers' claims; then every
 * copy agrees on one winner, the earliest claim, then the lower user id, then device. Only the
 * winner writes the take; a loser drops its run before making any edit.
 */
import * as v from 'valibot'

import type { SpaceRoots } from './space/doc'
import { CLAIM_KEY_SEPARATOR, claimEntrySchema } from './space/schema'
import type { AgentRun, TaskId } from './types'

export type ClaimEntry = v.InferOutput<typeof claimEntrySchema>

/** Which contest a claim enters: the run after its last claim, or after its start. */
export function claimBase(run: Pick<AgentRun, 'claim'>): string {
  const { claim } = run
  return claim ? [claim.user, claim.device, claim.at].join(' ') : ''
}

export function writeClaim(roots: SpaceRoots, entry: ClaimEntry): void {
  const key = [entry.task, entry.run, entry.base, entry.user, entry.device].join(
    CLAIM_KEY_SEPARATOR
  )
  roots.claims.set(key, entry)
}

function order(a: string, b: string): number {
  if (a === b) return 0
  return a < b ? -1 : 1
}

/** The claim that wins a contest, as every copy holding the same claims settles it. */
export function claimWinner(
  roots: SpaceRoots,
  contest: { task: TaskId; run: string; base: string }
): ClaimEntry | null {
  const entries: ClaimEntry[] = []
  for (const value of roots.claims.values()) {
    const parsed = v.safeParse(claimEntrySchema, value)
    if (!parsed.success) continue
    const entry = parsed.output
    if (entry.task === contest.task && entry.run === contest.run && entry.base === contest.base) {
      entries.push(entry)
    }
  }
  entries.sort((a, b) => a.at - b.at || order(a.user, b.user) || order(a.device, b.device))
  return entries[0] ?? null
}
