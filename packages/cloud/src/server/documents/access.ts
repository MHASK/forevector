import type { DocumentAccess, DocumentPermission } from '#cloud/contract'
import type { AccessRequest } from '#cloud/server/auth/access-control'
import {
  documentAccessFacts,
  documentGrantsFrom,
  type AccessDatabase,
  type DocumentAccessGrant
} from '#cloud/server/teams/access'
import { uniq } from 'es-toolkit'

export type { AccessDatabase }

/**
 * Everything that gives a user access to a document, each checked against its role table: a live
 * document, or one in Trash. Forevector: one resolution for the workspace, its teams, projects,
 * groups, and the file's own grants (`#cloud/server/teams/access`), which everything that opens or
 * lists documents goes through.
 */
async function documentAccessGrants(
  database: AccessDatabase,
  userId: string,
  documentId: string,
  place: 'live' | 'trash' = 'live'
): Promise<DocumentAccessGrant[]> {
  const facts = await documentAccessFacts(database, userId, documentId, place)
  return facts ? documentGrantsFrom(facts) : []
}

function grantsAllow(grants: DocumentAccessGrant[], request: AccessRequest): boolean {
  return grants.some((grant) => grant.can(request))
}

export async function resolveDocumentAccess(
  database: AccessDatabase,
  userId: string,
  documentId: string
): Promise<DocumentAccess | undefined> {
  const grants = await documentAccessGrants(database, userId, documentId)
  if (!grantsAllow(grants, { document: ['read'] })) return undefined
  // Forevector: commenting is a permission of its own, between viewing and editing.
  let permission: DocumentPermission = 'view'
  if (grantsAllow(grants, { document: ['edit'] })) permission = 'edit'
  else if (grantsAllow(grants, { document: ['comment'] })) permission = 'comment'
  return {
    permission,
    canManageSharing: grantsAllow(grants, { document: ['share'] }),
    sources: uniq(grants.map((grant) => grant.source))
  }
}

/**
 * What the user may do with a live document's comments, or undefined when they may not read it:
 * those who may comment write them (Forevector: not those who may only view), and those who can
 * edit may delete anyone's comments.
 */
export async function resolveDocumentCommentAccess(
  database: AccessDatabase,
  userId: string,
  documentId: string
): Promise<{ canComment: boolean; canModerate: boolean } | undefined> {
  const grants = await documentAccessGrants(database, userId, documentId)
  if (!grantsAllow(grants, { document: ['read'] })) return undefined
  return {
    canComment: grantsAllow(grants, { document: ['comment'] }),
    canModerate: grantsAllow(grants, { document: ['moderate'] })
  }
}

export function canEditDocument(access: DocumentAccess): boolean {
  return access.permission === 'edit'
}

/** Whether the user may delete the document; `documentRoles` and `workspaceRoles` decide who. */
export async function canDeleteDocument(
  database: AccessDatabase,
  userId: string,
  documentId: string
): Promise<boolean> {
  const grants = await documentAccessGrants(database, userId, documentId)
  return grantsAllow(grants, { document: ['delete'] })
}

/** Whether the user may restore the document from Trash, or delete it there for good. */
export async function trashedDocumentAllows(
  database: AccessDatabase,
  userId: string,
  documentId: string,
  action: 'delete' | 'purge'
): Promise<boolean> {
  const grants = await documentAccessGrants(database, userId, documentId, 'trash')
  return grantsAllow(grants, { document: [action] })
}
