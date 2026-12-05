/**
 * The workspace Home's sidebar shows, picked in the switcher at its top as Figma's file
 * browser picks a team: one of the person's workspaces on the server Home shows, or this device,
 * whose drafts are kept nowhere else. This device is the only one while signed out, before Cloud
 * answers, and in a build without Cloud. A workspace Home opens picks it too, and the pick is kept
 * on this device, so Home's other places leave the sidebar on it.
 */
import { useLocalStorage } from '@vueuse/core'
import { computed, ref, watch } from 'vue'

import { IS_BROWSER } from '@onnich/core/constants'

import type { HomeLocationView } from '@/app/home/locations'

/** This device among the workspaces: the files Home keeps only here. */
export const THIS_DEVICE = 'device'

/** A workspace as the switcher reads it; the server's community gallery is nobody's own. */
export interface SwitcherWorkspace {
  id: string
  public?: boolean
}

/** A place Home shows, as far as the switcher reads it. */
export interface SwitcherLocation {
  kind: string
  id?: string
}

export type SwitcherEntry<W extends SwitcherWorkspace> =
  | { kind: 'workspace'; id: string; workspace: W }
  | { kind: 'device'; id: typeof THIS_DEVICE }

const picked = !IS_BROWSER
  ? ref<string | null>(null)
  : useLocalStorage<string | null>('forevector:home-workspace', null, { writeDefaults: false })

const ownOf = <W extends SwitcherWorkspace>(workspaces: readonly W[]) =>
  workspaces.filter((workspace) => !workspace.public)

/** What the switcher lists: the person's own workspaces, then this device. */
export function switcherEntries<W extends SwitcherWorkspace>(
  workspaces: readonly W[]
): SwitcherEntry<W>[] {
  return [
    ...ownOf(workspaces).map((workspace) => ({
      kind: 'workspace' as const,
      id: workspace.id,
      workspace
    })),
    { kind: 'device', id: THIS_DEVICE }
  ]
}

/**
 * The workspace the sidebar shows: the one Home has open, this device while Home lists its drafts,
 * else the one picked last while it is still the person's, else their first; this device when they
 * have none.
 */
export function currentHomeWorkspace(
  location: SwitcherLocation,
  workspaces: readonly SwitcherWorkspace[],
  pick: string | null
): string {
  const own = ownOf(workspaces)
  if (own.length === 0) return THIS_DEVICE
  const opened = location.kind === 'workspace' ? location.id : undefined
  if (opened && own.some((workspace) => workspace.id === opened)) return opened
  if (location.kind === 'drafts' || pick === THIS_DEVICE) return THIS_DEVICE
  return (own.find((workspace) => workspace.id === pick) ?? own[0]).id
}

/** Where picking an entry takes Home: the workspace, or this device's drafts. */
export function homeWorkspaceLocation(id: string): HomeLocationView {
  return id === THIS_DEVICE ? { kind: 'drafts', id: 'drafts' } : { kind: 'workspace', id }
}

/**
 * The sidebar's workspace for the place Home shows and the person's workspaces, remembered while
 * they have any, so signing out and back in, or a refresh while Cloud checks, keeps the pick.
 */
export function useHomeWorkspace(
  source: () => { location: SwitcherLocation; workspaces: readonly SwitcherWorkspace[] }
) {
  const current = computed(() => {
    const { location, workspaces } = source()
    return currentHomeWorkspace(location, workspaces, picked.value)
  })
  const hasOwn = computed(() => ownOf(source().workspaces).length > 0)
  watch(
    [current, hasOwn],
    ([id, own]) => {
      if (own) picked.value = id
    },
    { immediate: true }
  )
  return { current }
}
