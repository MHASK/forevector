import { sql, type Kysely } from 'kysely'

import { dropTables, now, required } from './schema'

/**
 * Which room protocol each team file's live room uses, 1 for every file there is, and
 * the protocols each member's editors opened a workspace's files with lately, so the server moves
 * a file to protocol 2 only once they all open it. An administrator may let a workspace's files
 * move anyway; `room_protocol_ready_at` is when.
 *
 * The previous release reads none of it: its editors and server keep protocol 1. A rollback
 * refuses while any file's room uses protocol 2, since the previous release would let editors
 * that hold every layer in the room into a room that holds only edits.
 */
export async function up(database: Kysely<unknown>): Promise<void> {
  await database.schema
    .alterTable('document')
    .addColumn('room_protocol', 'smallint', (column) => column.notNull().defaultTo(1))
    .execute()
  await database.schema
    .alterTable('document')
    .addCheckConstraint('document_room_protocol_check', sql`room_protocol in (1, 2)`)
    .execute()
  await database.schema
    .alterTable('workspace')
    .addColumn('room_protocol_ready_at', 'timestamptz')
    .execute()
  await database.schema
    .createTable('workspace_room_client')
    .addColumn('workspace_id', 'uuid', (column) =>
      column.notNull().references('workspace.id').onDelete('cascade')
    )
    .addColumn('user_id', 'text', required)
    .addColumn('room_protocol', 'smallint', required)
    .addColumn('last_seen_at', 'timestamptz', now)
    .addPrimaryKeyConstraint('workspace_room_client_pkey', [
      'workspace_id',
      'user_id',
      'room_protocol'
    ])
    .execute()
}

export async function down(database: Kysely<unknown>): Promise<void> {
  const { rows } = await sql<{
    count: string
  }>`select count(*) as count from document where room_protocol <> 1`.execute(database)
  if (Number(rows[0]?.count ?? 0) > 0) {
    throw new Error(
      'Files use room protocol 2; save each and move it back to 1 before rolling back migration 033'
    )
  }
  await dropTables(database, ['workspace_room_client'])
  await database.schema.alterTable('workspace').dropColumn('room_protocol_ready_at').execute()
  await database.schema
    .alterTable('document')
    .dropConstraint('document_room_protocol_check')
    .execute()
  await database.schema.alterTable('document').dropColumn('room_protocol').execute()
}
