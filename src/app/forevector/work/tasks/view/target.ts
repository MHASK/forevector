/**
 * Forevector: where a task points and which space it belongs to. A task points at a file, or a page
 * or a frame in it (`TaskTarget`). The create dialog carries each level with its name, as the
 * context chips under Aura's new-task fields (`.ui-workspaces-create-context`, aura-shell
 * `components/ui/workspaces-create.css:54-75`); taking a chip off drops that level and the ones
 * inside it.
 */
import { CLOUD_STORAGE_PROVIDER_ID } from '@/app/cloud/integration'
import { documentIdentity, type DocumentIdentitySource } from '@/app/document/identity'
import { DEVICE_SPACE, projectSpaceId } from '@/app/forevector/work/model'
import type {
  FileKey,
  SpaceId,
  TaskTarget,
  TaskStatus,
  WorkSnapshot
} from '@/app/forevector/work/types'

/** The open document as the Tasks tab reads it. */
export type TaskFileSource = DocumentIdentitySource

/**
 * The file's key in a space: a team file's server document id, any other file its document
 * identity (`file:<path>`, a handle's id, `storage:[…]`, or an unsaved copy's `recovery:<id>`).
 */
export function taskFileKey(source: TaskFileSource): FileKey {
  const binding = source.getStorageBinding()
  if (binding?.providerId === CLOUD_STORAGE_PROVIDER_ID) return binding.documentId
  return documentIdentity(source)
}

/**
 * The space the file's tasks live in: its server project's, when this copy holds that space, else
 * the device's own.
 */
export function taskSpaceOf(source: TaskFileSource, snapshot: WorkSnapshot): SpaceId {
  const binding = source.getStorageBinding()
  if (
    binding?.providerId === CLOUD_STORAGE_PROVIDER_ID &&
    binding.profileId &&
    binding.containerId
  ) {
    const project = projectSpaceId(binding.profileId, binding.containerId)
    if (snapshot.spaces.has(project)) return project
  }
  return DEVICE_SPACE
}

/** A target with each level's name, as the create dialog shows it before the task exists. */
export interface TargetDraft {
  readonly fileKey: FileKey
  readonly fileLabel: string
  readonly pageId?: string
  readonly pageLabel?: string
  readonly nodeId?: string
  readonly nodeLabel?: string
}

/** What a new task starts from: its status, and where it points. */
export interface TaskDraft {
  readonly status?: TaskStatus
  readonly target?: TargetDraft | null
}

export type TargetLevel = 'file' | 'page' | 'node'

export interface TargetChip {
  readonly level: TargetLevel
  readonly label: string
}

/** The chips a draft shows, file first. */
export function targetChips(draft: TargetDraft | null | undefined): TargetChip[] {
  if (!draft) return []
  const chips: TargetChip[] = [{ level: 'file', label: draft.fileLabel }]
  if (draft.pageId) chips.push({ level: 'page', label: draft.pageLabel ?? '' })
  if (draft.pageId && draft.nodeId) chips.push({ level: 'node', label: draft.nodeLabel ?? '' })
  return chips
}

/** The draft with `level` and every level inside it taken off; no target once the file goes. */
export function withoutLevel(draft: TargetDraft, level: TargetLevel): TargetDraft | null {
  if (level === 'file') return null
  if (level === 'page') return { fileKey: draft.fileKey, fileLabel: draft.fileLabel }
  return {
    fileKey: draft.fileKey,
    fileLabel: draft.fileLabel,
    pageId: draft.pageId,
    pageLabel: draft.pageLabel
  }
}

/** The target a task keeps: the innermost level's name as its label. */
export function targetOf(draft: TargetDraft | null | undefined): TaskTarget | null {
  if (!draft) return null
  const page = draft.pageId ? { pageId: draft.pageId } : {}
  const node = draft.pageId && draft.nodeId ? { nodeId: draft.nodeId } : {}
  const label =
    (node.nodeId ? draft.nodeLabel : undefined) ??
    (page.pageId ? draft.pageLabel : undefined) ??
    draft.fileLabel
  return { fileKey: draft.fileKey, ...page, ...node, label }
}
