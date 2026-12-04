// Forevector: Cloud lists canvas projects beside the editor's files.
import type { ListedDocumentKind } from '@/components/document/kinds'

/** A place the home tab lists documents from. */
export type { HomeLocationView as HomeLocation } from '@/app/home/locations'

export type HomeCloudAccount = {
  id: string
  name: string
  email: string
  image?: string | null
  /** The Cloud server's host, such as `cloud.openpencil.dev`. */
  host: string
}

/** Where a Cloud document stands between this device and the server. */
export type CloudSyncState =
  | 'synced'
  | 'uploading'
  | 'pending'
  | 'offline'
  | 'conflict'
  | 'error'
  | 'trashed'

export type CloudDocumentRow = {
  id: string
  name: string
  /** A design or a board, when Cloud says which. */
  kind?: ListedDocumentKind
  previewURL?: string | null
  editedAt: string
  /** Forevector: when it changed, for the file browser to say it as Figma's does. */
  updatedAt?: string
  editedBy?: string
  sync: CloudSyncState
  /** Shared beyond the workspace, with people or a link. */
  shared?: boolean
  /** Forevector: `comment` too. */
  permission: 'edit' | 'comment' | 'view'
  /** The library the document is published as in its workspace. */
  libraryName?: string
  /** Forevector: the project it is filed under, null for a draft. */
  projectId?: string | null
  /** Forevector: whether its library reaches the whole workspace rather than its team. */
  libraryWorkspaceWide?: boolean
  /** Forevector: who made it, whose face its card shows; null when Cloud does not say. */
  owner?: { id: string; name: string; image?: string | null } | null
  /** Forevector: whether Home's archive holds it, the mark its list's "Hiding archived" reads. */
  archived?: boolean
  /** Forevector: whether the person may archive it here. */
  archivable?: boolean
}

/** A document in Trash as Home lists it. */
export type CloudTrashRow = {
  id: string
  name: string
  kind?: ListedDocumentKind
  /** The workspace it was deleted from, when it was, and by whom. */
  metadata: string
  /** Whole days until it is deleted for good, at least 1 while it is still listed. */
  daysLeft: number
  /** The person may delete it for good now, not only restore it. */
  canPurge: boolean
}

/** Forevector: a project as Home shows it, a folder of files as Figma's file browser draws one. */
export type CloudProjectCard = {
  id: string
  name: string
  /** What it holds, or where it is. */
  metadata: string
  previewURL?: string | null
}
