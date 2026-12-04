import { sql, type Kysely } from 'kysely'

import { replaceChecks } from './schema'

/**
 * Forevector: a file can be shared to comment on, between viewing and editing: a link, a person's
 * grant, an invitation, and a group's grant each take `comment`, and viewing no longer includes
 * commenting. A rollback refuses while anything grants `comment`, rather than turn it into more
 * or less access than was given; change those to view or edit first.
 */
const TABLES = ['document_grant', 'document_invitation', 'document_share', 'document_group_grant']

export async function up(database: Kysely<unknown>): Promise<void> {
  await replaceChecks(
    database,
    'widen',
    TABLES.map((table) => [table, 'permission', ['view', 'comment', 'edit']] as const)
  )
}

export async function down(database: Kysely<unknown>): Promise<void> {
  for (const table of TABLES) {
    const { rows } = await sql<{
      count: string
    }>`select count(*) as count from ${sql.table(table)} where permission = 'comment'`.execute(
      database
    )
    if (Number(rows[0]?.count ?? 0) > 0) {
      throw new Error(`${table} still grants comment; change it before rolling back migration 032`)
    }
  }
  await replaceChecks(
    database,
    'narrow',
    TABLES.map((table) => [table, 'permission', ['view', 'edit']] as const)
  )
}
