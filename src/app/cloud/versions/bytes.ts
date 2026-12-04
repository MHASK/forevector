/**
 * Forevector: a team file's version as `.fig` bytes, for the file history's read-only view of it
 * (`src/app/forevector/versions/history/`), which opens every file's versions in one panel.
 */
import { downloadCloudDocument } from '@open-pencil/cloud/client'
import type { DocumentVersion } from '@open-pencil/cloud/contract'

import type { EditorStore } from '@/app/editor/session'
import { storageFetch } from '@/app/integrations/storage/s3/fetch'

import { cloudShareTarget } from '../sharing/document'

export async function versionBytes(
  store: EditorStore,
  version: DocumentVersion,
  signal?: AbortSignal
): Promise<Uint8Array> {
  const binding = store.getStorageBinding()
  const target = binding && cloudShareTarget(binding)
  if (!target) throw new Error('This document is not on a Cloud server')
  const { document } = await target.client.getDocumentVersion(target.documentId, version.id)
  return downloadCloudDocument(document, storageFetch, { signal })
}
