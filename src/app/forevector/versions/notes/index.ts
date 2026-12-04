/**
 * Forevector: the Review's Notes, the plain lines shown above its conversation only when true
 * (plans: `diff.md`, SIMPLIFIED FOR DESIGN). Pure: they read a branch's `ChangeSet` and what is
 * known of the file's other open branches.
 *
 * - A ripple: "Also changes 12 other screens via Color/Surface", one per shared component,
 *   variable or style whose change reaches screens the branch did not change itself.
 * - A branch clash: "Bea is changing Hero / CTA on another branch", one per other open branch
 *   whose latest round changed a layer this branch changes too.
 */
import type { ChangeSet } from '@/app/forevector/versions/engine/types'
import type { BranchId } from '@/app/forevector/versions/types'

export interface RippleNote {
  /** The piece whose change reaches the screens: a component, variable or style. */
  readonly causeId: string
  /** Its name, as "Color/Surface". */
  readonly causeName: string
  /** The screens it reaches that the branch did not change itself, in the change set's order. */
  readonly frameIds: readonly string[]
}

/** "Also changes N other screens via <cause>": each cause reaching screens only through it. */
export function rippleNotes(changes: ChangeSet): RippleNote[] {
  const names = new Map(changes.pieces.map((piece) => [piece.id, piece.name]))
  const affected = new Set(
    changes.frames.filter((frame) => frame.status === 'affected').map((frame) => frame.id)
  )
  const byCause = new Map<string, Set<string>>()
  for (const effect of changes.effects) {
    const frames = byCause.get(effect.causeId) ?? new Set<string>()
    for (const frame of effect.frames) if (affected.has(frame.frameId)) frames.add(frame.frameId)
    byCause.set(effect.causeId, frames)
  }
  const order = new Map(changes.frames.map((frame, index) => [frame.id, index]))
  return [...byCause]
    .filter(([, frames]) => frames.size > 0)
    .map(([causeId, frames]) => ({
      causeId,
      causeName: names.get(causeId) ?? causeId,
      frameIds: [...frames].toSorted((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
    }))
    .toSorted((a, b) => b.frameIds.length - a.frameIds.length)
}

/** Another open branch of the same file, with what this device knows of its changes. */
export interface OtherBranch {
  readonly id: BranchId
  readonly name: string
  /** Who is changing it: a person's user id, or an agent's name. */
  readonly by: string
  readonly byAgent: boolean
  /** The pieces its latest round changed, or null when this device cannot know them. */
  readonly pieceIds: readonly string[] | null
}

export interface ClashNote {
  readonly branchId: BranchId
  readonly branchName: string
  readonly by: string
  readonly byAgent: boolean
  /** The layers both branches change, by id and their name here; the first names the line. */
  readonly layers: readonly { readonly id: string; readonly name: string }[]
}

/** "<person> is changing <layer> on another branch": each other branch changing a layer this does. */
export function clashNotes(changes: ChangeSet, others: readonly OtherBranch[]): ClashNote[] {
  const mine = new Map(changes.pieces.map((piece) => [piece.id, piece.name]))
  return others.flatMap((other) => {
    const layers = [...new Set(other.pieceIds)].flatMap((id) => {
      const name = mine.get(id)
      return name === undefined ? [] : [{ id, name }]
    })
    if (layers.length === 0) return []
    return [
      {
        branchId: other.id,
        branchName: other.name,
        by: other.by,
        byAgent: other.byAgent,
        layers
      }
    ]
  })
}
