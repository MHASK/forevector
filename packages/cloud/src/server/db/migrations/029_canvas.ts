import { sql, type Kysely } from 'kysely'

import { replaceChecks } from './schema'

/**
 * Forevector: a document can be a canvas, a project of HTML artboards stored as canvas bundles.
 * A canvas never becomes a design, so a rollback refuses while any canvas is left rather than
 * leave a bundle where a `.fig` file is expected; delete them, or export them as folders, first.
 */
export async function up(database: Kysely<unknown>): Promise<void> {
  await replaceChecks(database, 'widen', [
    ['document', 'kind', ['design', 'board', 'slides', 'canvas']]
  ])
}

export async function down(database: Kysely<unknown>): Promise<void> {
  const { rows } = await sql<{
    count: string
  }>`select count(*) as count from document where kind = 'canvas'`.execute(database)
  if (Number(rows[0]?.count ?? 0) > 0) {
    throw new Error('Canvas documents remain; delete them before rolling back migration 029')
  }
  await replaceChecks(database, 'narrow', [['document', 'kind', ['design', 'board', 'slides']]])
}
