import type { Kysely } from 'kysely'

import { addIndexes, dropTables, now, required } from './schema'

/**
 * Forevector: a workspace's audit log. Each row is one change its administrators may read: who
 * made it, what it was, what it changed, how that was before and after, and when. Names are
 * written down as they were, so the log still reads once a team or person is gone.
 */
const TABLES = ['workspace_audit_event']

export async function up(database: Kysely<unknown>): Promise<void> {
  await database.schema
    .createTable('workspace_audit_event')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('workspace_id', 'uuid', (column) =>
      column.notNull().references('workspace.id').onDelete('cascade')
    )
    .addColumn('actor_id', 'text', required)
    .addColumn('action', 'text', required)
    .addColumn('target_kind', 'text', required)
    .addColumn('target_id', 'text', required)
    .addColumn('target_name', 'text')
    .addColumn('before', 'jsonb')
    .addColumn('after', 'jsonb')
    .addColumn('created_at', 'timestamptz', now)
    // The order changes were made in, for those one millisecond holds several of.
    .addColumn('seq', 'bigint', (column) => column.notNull().generatedAlwaysAsIdentity())
    .execute()
  await addIndexes(database, [
    ['workspace_audit_event', ['workspace_id', 'created_at desc']],
    ['workspace_audit_event', ['workspace_id', 'target_id']]
  ])
}

export async function down(database: Kysely<unknown>): Promise<void> {
  await dropTables(database, TABLES)
}
