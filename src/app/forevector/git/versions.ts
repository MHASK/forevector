/**
 * Forevector: how branches treat a main kept in a git folder (phase 1, `plans/git-storage.md` §3).
 * Its branches are device copies, as a device file's are: the folder on disk changes only when a
 * branch merges, and that merge is a commit. Phase 2 makes each branch a git ref of its own
 * (`refs.ts`), committed without checking it out.
 */
import * as v from 'valibot'

import { exportFigFile } from '@open-pencil/core/io/formats/fig'

import type { DocumentBytes } from '@/app/forevector/versions/lifecycle'
import type { StorageLocation } from '@/app/integrations/storage/types'

import { GIT_STORAGE_PROVIDER_ID, gitFileName, gitFolderOf, isGitBinding } from './binding'
import { readGitDocument } from './folder'
import { storedFileKeySchema } from './schema'

/**
 * Main's bytes as a `.fig`, read from its git folder, for a branch's base or a merge's "main
 * now" when main's tab is not open; null for a main kept anywhere else.
 */
export async function gitMainBytes(
  place: StorageLocation | null | undefined,
  name?: string | null
): Promise<DocumentBytes | null> {
  if (!isGitBinding(place)) return null
  const dir = gitFolderOf(place)
  const { graph } = await readGitDocument(dir)
  const documentName = name || gitFileName(dir)
  const bytes = await exportFigFile(graph, { documentName })
  return { bytes, name: documentName, kind: graph.documentKind }
}

/** The git folder of the file a versions file key names (`storage:[provider,id]`), or null. */
export function gitFolderOfKey(fileKey: string): string | null {
  if (!fileKey.startsWith('storage:')) return null
  const parsed = v.safeParse(storedFileKeySchema, fileKey.slice('storage:'.length))
  if (!parsed.success) return null
  const [providerId, documentId] = parsed.output
  return providerId === GIT_STORAGE_PROVIDER_ID ? documentId : null
}
