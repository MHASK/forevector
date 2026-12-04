/**
 * Forevector: the team's skills for the open document: those its project's space holds
 * (`./team-doc.ts`). A file outside a project, or a device not signed in to its server, has no
 * team skills, and nothing can be shared from it. The skills library reads them on each refresh
 * and refreshes again when a teammate shares or takes one back.
 */
import type * as Y from 'yjs'

import type { Skill, SkillScan } from '@/app/ai/skills/types'
import { getActiveEditorStoreOrNull } from '@/app/editor/active-store'
import { DEVICE_SPACE } from '@/app/forevector/work/model'
import { isSyncedWorkStore } from '@/app/forevector/work/store'
import { taskSpaceOf } from '@/app/forevector/work/tasks/view/target'
import type { Space } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'

import {
  readTeamSkillRecords,
  removeTeamSkill,
  teamSkillRecord,
  teamSkillsFromRecords,
  teamSkillsRoot,
  writeTeamSkill
} from './team-doc'

/** The open document's project space and its document, when this device holds it. */
export interface TeamSpace {
  readonly space: Space
  readonly doc: Y.Doc
  readonly canShare: boolean
}

export function currentTeamSpace(): TeamSpace | null {
  const store = useWorkStore()
  const editor = getActiveEditorStoreOrNull()
  if (!editor || !isSyncedWorkStore(store)) return null
  const id = taskSpaceOf(editor, store.snapshot.value)
  const space = store.snapshot.value.spaces.get(id)
  const doc = id === DEVICE_SPACE ? null : store.spaceDoc(id)
  if (space?.kind !== 'project' || !doc) return null
  return { space, doc, canShare: space.role !== 'viewer' }
}

const watched = new WeakSet<Y.Doc>()

/**
 * The open document's team skills. `onChange` runs when a teammate's share or removal reaches
 * this device, once per space document however often this is read.
 */
export function readTeamSkills(onChange?: () => void): SkillScan {
  const team = currentTeamSpace()
  if (!team) return { skills: [], problems: [] }
  if (onChange && !watched.has(team.doc)) {
    watched.add(team.doc)
    teamSkillsRoot(team.doc).observe(() => onChange())
  }
  return teamSkillsFromRecords(readTeamSkillRecords(team.doc), 'Team')
}

/** Whether `name` is one of the open document's team skills. */
export function isTeamSkill(name: string): boolean {
  const team = currentTeamSpace()
  return !!team && readTeamSkillRecords(team.doc).some((record) => record.name === name)
}

export type ShareResult =
  | { ok: true; skipped: string[] }
  | { ok: false; reason: 'no-team' | 'viewer' | 'too-large' }

/** Shares `skill` with the open document's project, replacing a team skill of the same name. */
export async function shareSkillWithTeam(skill: Skill): Promise<ShareResult> {
  const team = currentTeamSpace()
  if (!team) return { ok: false, reason: 'no-team' }
  if (!team.canShare) return { ok: false, reason: 'viewer' }
  const draft = await teamSkillRecord(skill, { by: useWorkStore().actor.user, at: Date.now() })
  if (!draft.ok) return draft
  writeTeamSkill(team.doc, draft.record)
  return { ok: true, skipped: draft.skipped }
}

/** Takes a skill back from the open document's project. */
export function unshareTeamSkill(name: string): boolean {
  const team = currentTeamSpace()
  if (!team?.canShare) return false
  removeTeamSkill(team.doc, name)
  return true
}
