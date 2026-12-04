/**
 * Forevector: the project a Board card is filed under, for the Board's project tabs: its file's
 * project when Home lists the file, else the server project whose space holds the task, else this
 * device's drafts.
 */
import type { Space } from '@/app/forevector/work/types'
import type { HomeProject } from '@/app/home/files/model'
import { cloudProject } from '@/app/home/files/sources'

export function cardProject(
  file: HomeProject | undefined,
  space: Space | undefined,
  known: readonly HomeProject[],
  drafts: HomeProject
): HomeProject {
  if (file) return file
  if (space?.kind !== 'project' || !space.projectId) return drafts
  const id = cloudProject(space.projectId)
  return known.find((project) => project.id === id) ?? { id, name: space.key }
}
