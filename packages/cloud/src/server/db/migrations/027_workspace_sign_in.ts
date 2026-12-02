import type { Kysely } from 'kysely'

import { addChecks, addIndexes, dropTables, now, required, ROLES } from './schema'

/**
 * Forevector: how people join a workspace without an emailed invitation. A workspace claims email
 * domains, and someone who signs in with a verified address there joins at the role it sets,
 * viewer until an administrator says otherwise; a domain belongs to one workspace on the server.
 * An invite link lets anyone holding it join the workspace, or one of its teams, at a role until
 * it expires or is revoked; its secret is kept only as a digest, as an invitation's is.
 */
const TABLES = ['workspace_domain', 'workspace_invite_link']

export async function up(database: Kysely<unknown>): Promise<void> {
  await database.schema
    .alterTable('workspace')
    .addColumn('domain_join_role', 'text', (column) => column.notNull().defaultTo('viewer'))
    .execute()
  await database.schema
    .createTable('workspace_domain')
    .addColumn('domain', 'text', (column) => column.primaryKey())
    .addColumn('workspace_id', 'uuid', (column) =>
      column.notNull().references('workspace.id').onDelete('cascade')
    )
    .addColumn('created_by', 'text', required)
    .addColumn('created_at', 'timestamptz', now)
    .execute()
  await database.schema
    .createTable('workspace_invite_link')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('workspace_id', 'uuid', (column) =>
      column.notNull().references('workspace.id').onDelete('cascade')
    )
    .addColumn('team_id', 'uuid', (column) => column.references('team.id').onDelete('cascade'))
    .addColumn('role', 'text', required)
    .addColumn('token_hash', 'text', required)
    .addColumn('created_by', 'text', required)
    .addColumn('created_at', 'timestamptz', now)
    .addColumn('expires_at', 'timestamptz', required)
    .addColumn('revoked_at', 'timestamptz')
    .addColumn('use_count', 'integer', (column) => column.notNull().defaultTo(0))
    .addColumn('last_used_at', 'timestamptz')
    .execute()
  await addChecks(database, [
    ['workspace', 'domain_join_role', ROLES],
    ['workspace_invite_link', 'role', ROLES]
  ])
  await addIndexes(database, [
    ['workspace_domain', ['workspace_id']],
    ['workspace_invite_link', ['workspace_id', 'revoked_at']]
  ])
}

export async function down(database: Kysely<unknown>): Promise<void> {
  await dropTables(database, TABLES)
  await database.schema
    .alterTable('workspace')
    .dropConstraint('workspace_domain_join_role_check')
    .execute()
  await database.schema.alterTable('workspace').dropColumn('domain_join_role').execute()
}
