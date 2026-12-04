/**
 * Forevector: main's value of what an open branch changed, for the Design panel's hover (plans:
 * `versions-build.md`): from the branch's three-way diff (`diffThreeWay`), each layer's changed
 * properties by layer id, and main's value of one, main's own when main changed it since the
 * branch began, else the base's, which main still holds.
 */
import type { ChangeSet, PropertyChange, PropertyGroup } from '../engine/types'

export type ChangedProperties = ReadonlyMap<string, readonly PropertyChange[]>

/** Each layer's changed properties, by its id. */
export function changedProperties(changes: ChangeSet): Map<string, PropertyChange[]> {
  const byLayer = new Map<string, PropertyChange[]>()
  for (const piece of changes.pieces) {
    if (piece.kind !== 'layer' || piece.properties.length === 0) continue
    byLayer.set(piece.id, piece.properties)
  }
  return byLayer
}

/** Main's value of a changed property in words, or null where main has none (a new layer). */
export function mainValueText(change: PropertyChange): string | null {
  return change.mainChanged ? change.mainText : change.before
}

/** The changes of a layer in the given groups that main has a value for. */
export function mainValuesIn(
  changed: ChangedProperties,
  layerId: string,
  groups: readonly PropertyGroup[]
): { label: string; value: string }[] {
  return (changed.get(layerId) ?? []).flatMap((change) => {
    const value = mainValueText(change)
    return groups.includes(change.group) && value !== null && !change.nudge
      ? [{ label: change.label, value }]
      : []
  })
}
