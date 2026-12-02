import { sql, type Kysely } from 'kysely'

import { addIndexes, dropTables, now, required } from './schema'

/**
 * Forevector: what a person starred, a file or a project, for Home's Starred list. Each star is
 * one person's alone and names exactly one of the two; deleting the file or project takes its
 * stars with it. Stars are listed per workspace, so each keeps the workspace it was made in.
 */
export async function up(database: Kysely<unknown>): Promise<void> {
  await database.schema
    .createTable('star')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('user_id', 'text', required)
    .addColumn('workspace_id', 'uuid', (column) =>
      column.notNull().references('workspace.id').onDelete('cascade')
    )
    .addColumn('document_id', 'uuid', (column) =>
      column.references('document.id').onDelete('cascade')
    )
    .addColumn('project_id', 'uuid', (column) =>
      column.references('project.id').onDelete('cascade')
    )
    .addColumn('created_at', 'timestamptz', now)
    .addUniqueConstraint('star_user_id_document_id_key', ['user_id', 'document_id'])
    .addUniqueConstraint('star_user_id_project_id_key', ['user_id', 'project_id'])
    .addCheckConstraint('star_target_check', sql`num_nonnulls(document_id, project_id) = 1`)
    .execute()
  await addIndexes(database, [['star', ['user_id', 'workspace_id']]])
}

export async function down(database: Kysely<unknown>): Promise<void> {
  await dropTables(database, ['star'])
}
