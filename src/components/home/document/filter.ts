import type { DocumentKind } from '@onnich/scene-graph'

import type { ListedDocumentKind } from '@/components/document/kinds'

/** Which files a list shows: every file, or one kind of them. */
export type DocumentKindFilter = 'all' | DocumentKind

/** Whether a file of `kind` passes `filter`. Canvas projects are listed too. */
export function ofKind(kind: ListedDocumentKind, filter: DocumentKindFilter): boolean {
  return filter === 'all' || kind === filter
}
