import { describe, expect, test } from 'bun:test'

import { createCloudTestDatabase } from '#cloud-tests/helpers/database'
import { CloudMigrationProvider } from '#cloud/server/db/migrate'
import { Migrator } from 'kysely/migration'

describe('team migrations', () => {
  test('keep every file a draft and every published library the workspace’s', async () => {
    const context = await createCloudTestDatabase()
    const database = context.database
    try {
      const migrator = new Migrator({ db: database, provider: new CloudMigrationProvider() })
      expect((await migrator.migrateTo('025_document_licensing')).error).toBeUndefined()
      const workspaceId = crypto.randomUUID()
      const published = crypto.randomUUID()
      const plain = crypto.randomUUID()
      await database
        .insertInto('workspace')
        .values({ id: workspaceId, name: 'Studio', slug: 'studio', createdBy: 'o', ownerId: 'o' })
        .execute()
      // Written as the tables were before teams, without the columns this migration adds.
      for (const id of [published, plain]) {
        await database
          .insertInto('document')
          .values({ id, workspaceId, name: id, createdBy: 'o' })
          .execute()
      }
      const fileId = crypto.randomUUID()
      const libraryFileId = crypto.randomUUID()
      const revisionId = crypto.randomUUID()
      await database
        .insertInto('storageObject')
        .values([
          { id: fileId, objectKey: 'f', checksum: 'a', byteSize: 1, contentType: 'x/y' },
          { id: libraryFileId, objectKey: 'l', checksum: 'b', byteSize: 1, contentType: 'x/y' }
        ])
        .execute()
      await database
        .insertInto('documentRevision')
        .values({
          id: revisionId,
          documentId: published,
          parentRevisionId: null,
          storageObjectId: fileId,
          createdBy: 'o'
        })
        .execute()
      await database
        .insertInto('documentVersion')
        .values({
          id: crypto.randomUUID(),
          documentId: published,
          revisionId,
          kind: 'named',
          name: 'v1',
          description: null,
          createdBy: 'o',
          restoredFromVersionId: null,
          libraryId: crypto.randomUUID(),
          libraryRevisionId: crypto.randomUUID(),
          libraryName: 'Tokens',
          libraryAssetCount: 1,
          libraryPublishedAt: new Date(),
          libraryObjectId: libraryFileId
        })
        .execute()

      expect((await migrator.migrateToLatest()).error).toBeUndefined()
      const rows = await database
        .selectFrom('document')
        .select(['id', 'projectId', 'libraryWorkspaceWide'])
        .where('workspaceId', '=', workspaceId)
        .execute()
      expect(Object.fromEntries(rows.map((row) => [row.id, row]))).toEqual({
        [published]: { id: published, projectId: null, libraryWorkspaceWide: true },
        [plain]: { id: plain, projectId: null, libraryWorkspaceWide: false }
      })
      const workspace = await database
        .selectFrom('workspace')
        .select('domainJoinRole')
        .where('id', '=', workspaceId)
        .executeTakeFirstOrThrow()
      expect(workspace.domainJoinRole).toBe('viewer')
    } finally {
      await context.close()
    }
  })
})
