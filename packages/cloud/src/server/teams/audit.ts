import {
  ROOM_PROTOCOL_2_AUDIT_ACTIONS,
  type WorkspaceAuditAction,
  type WorkspaceAuditEvent,
  type WorkspaceAuditQuery,
  type WorkspaceAuditPage,
  type WorkspaceAuditTargetKind
} from '#cloud/contract'
import { userIdText } from '#cloud/server/db'
import type { AccessDatabase } from '#cloud/server/teams/access'
import { isEmptyObject } from 'es-toolkit'

/** The events one page of the audit log holds unless the request says. */
const DEFAULT_AUDIT_PAGE = 50

/** A change as the audit log records it. */
export type WorkspaceAuditRecord = {
  workspaceId: string
  actorId: string
  action: WorkspaceAuditAction
  target: { kind: WorkspaceAuditTargetKind; id: string; name?: string | null }
  before?: Record<string, unknown> | null
  after?: Record<string, unknown> | null
}

function state(value: Record<string, unknown> | null | undefined): string | null {
  return value && !isEmptyObject(value) ? JSON.stringify(value) : null
}

/**
 * Writes one change to a workspace's audit log. Pass the change's own transaction, so
 * the record stands or falls with it. Times are whole milliseconds, as pages of the log name them.
 */
export async function recordWorkspaceEvent(
  database: AccessDatabase,
  record: WorkspaceAuditRecord
): Promise<void> {
  await database
    .insertInto('workspaceAuditEvent')
    .values({
      id: crypto.randomUUID(),
      workspaceId: record.workspaceId,
      actorId: record.actorId,
      action: record.action,
      targetKind: record.target.kind,
      targetId: record.target.id,
      targetName: record.target.name ?? null,
      before: state(record.before),
      after: state(record.after),
      createdAt: new Date()
    })
    .execute()
}

/** Records a change to one document in its workspace's log; nothing for a document gone. */
export async function recordDocumentEvent(
  database: AccessDatabase,
  record: Omit<WorkspaceAuditRecord, 'workspaceId' | 'target'> & {
    documentId: string
    target?: WorkspaceAuditRecord['target']
  }
): Promise<void> {
  const document = await database
    .selectFrom('document')
    .select(['workspaceId', 'name'])
    .where('id', '=', record.documentId)
    .executeTakeFirst()
  if (!document) return
  const { documentId, target, ...rest } = record
  await recordWorkspaceEvent(database, {
    ...rest,
    workspaceId: document.workspaceId,
    target: target ?? { kind: 'document', id: documentId, name: document.name }
  })
}

function dateString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

/** A page of a workspace's audit log, newest first, narrowed by what the query names. */
export async function readWorkspaceAudit(
  database: AccessDatabase,
  workspaceId: string,
  query: WorkspaceAuditQuery,
  roomProtocol = 1
): Promise<WorkspaceAuditPage> {
  const limit = query.limit ?? DEFAULT_AUDIT_PAGE
  let select = database
    .selectFrom('workspaceAuditEvent')
    .leftJoin('user', (join) => join.onRef(userIdText, '=', 'workspaceAuditEvent.actorId'))
    .select([
      'workspaceAuditEvent.id',
      'workspaceAuditEvent.action',
      'workspaceAuditEvent.actorId',
      'user.name as actorName',
      'workspaceAuditEvent.targetKind',
      'workspaceAuditEvent.targetId',
      'workspaceAuditEvent.targetName',
      'workspaceAuditEvent.before',
      'workspaceAuditEvent.after',
      'workspaceAuditEvent.createdAt'
    ])
    .where('workspaceAuditEvent.workspaceId', '=', workspaceId)
  if (query.action) select = select.where('workspaceAuditEvent.action', '=', query.action)
  // Editors before room protocol 2 refuse a page naming an action they don't know.
  if (roomProtocol < 2) {
    select = select.where('workspaceAuditEvent.action', 'not in', [
      ...ROOM_PROTOCOL_2_AUDIT_ACTIONS
    ])
  }
  if (query.actorId) select = select.where('workspaceAuditEvent.actorId', '=', query.actorId)
  if (query.targetKind) {
    select = select.where('workspaceAuditEvent.targetKind', '=', query.targetKind)
  }
  if (query.targetId) select = select.where('workspaceAuditEvent.targetId', '=', query.targetId)
  if (query.before) {
    select = select.where('workspaceAuditEvent.createdAt', '<', new Date(query.before))
  }
  const rows = await select
    .orderBy('workspaceAuditEvent.createdAt', 'desc')
    .orderBy('workspaceAuditEvent.seq', 'desc')
    .limit(limit + 1)
    .execute()
  const page = pageOf(rows, limit)
  const events: WorkspaceAuditEvent[] = page.rows.map((row) => ({
    id: row.id,
    action: row.action,
    actor: { id: row.actorId, name: row.actorName },
    target: { kind: row.targetKind, id: row.targetId, name: row.targetName },
    before: row.before,
    after: row.after,
    createdAt: dateString(row.createdAt)
  }))
  return { events, nextBefore: page.nextBefore }
}

/**
 * The rows of one page and where the next starts. Pages break between moments, not within one, so
 * the events one change recorded together never straddle two pages; their moment is then the
 * next page's bound, a millisecond on, since the log keeps whole milliseconds.
 */
function pageOf<T extends { createdAt: Date | string }>(
  rows: readonly T[],
  limit: number
): { rows: T[]; nextBefore: string | null } {
  const page = rows.slice(0, limit)
  const next = rows[limit]
  const last = page.at(-1)
  if (!next || !last) return { rows: page, nextBefore: null }
  const moment = new Date(next.createdAt).getTime()
  if (new Date(last.createdAt).getTime() !== moment) {
    return { rows: page, nextBefore: dateString(last.createdAt) }
  }
  const whole = page.filter((row) => new Date(row.createdAt).getTime() !== moment)
  // A page of one moment alone goes on past it rather than repeat itself.
  if (whole.length === 0) return { rows: page, nextBefore: dateString(last.createdAt) }
  return { rows: whole, nextBefore: new Date(moment + 1).toISOString() }
}
