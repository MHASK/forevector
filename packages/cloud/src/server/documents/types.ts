import type { ObjectUpload } from '#cloud/server/objects'

export type CreateDocumentRecord = {
  id: string
  workspaceId: string
  name: string
  // A canvas project too.
  kind: 'design' | 'board' | 'slides' | 'canvas'
  createdBy: string
  /** The project it is filed under; none for a draft. */
  projectId?: string | null
}

export type CreateDocumentUploadResult = {
  id: string
  upload: ObjectUpload
}
