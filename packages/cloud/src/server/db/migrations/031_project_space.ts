import { sql, type Kysely } from 'kysely'

import { dropTables, now, required } from './schema'

/**
 * Forevector: the server's text copy of each project's work space, the Yjs document Home's Board
 * and tasks keep (files' stages and archived flags, tasks, their history and agent runs), merged
 * into one state on every write. Preview images never reach it. Deleting the project takes it.
 */
export async function up(database: Kysely<unknown>): Promise<void> {
  await database.schema
    .createTable('project_space')
    .addColumn('project_id', 'uuid', (column) =>
      column.primaryKey().references('project.id').onDelete('cascade')
    )
    .addColumn('state', 'bytea', required)
    .addColumn('bytes', 'integer', required)
    .addColumn('epoch', 'integer', (column) => column.notNull().defaultTo(0))
    .addColumn('updated_by', 'text')
    .addColumn('updated_at', 'timestamptz', now)
    .addCheckConstraint('project_space_bytes_check', sql`bytes >= 0`)
    .execute()
}

export async function down(database: Kysely<unknown>): Promise<void> {
  await dropTables(database, ['project_space'])
}
