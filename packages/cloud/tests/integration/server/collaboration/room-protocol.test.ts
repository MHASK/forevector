import { describe, expect, test } from 'bun:test'

import { contractClient, outcome } from '#cloud-tests/helpers/contract'
import { createCloudTestDatabase } from '#cloud-tests/helpers/database'
import { createMemoryObjectStore } from '#cloud-tests/helpers/objects'
import { checksumForURL, ROOM_PROTOCOL_HEADER } from '#cloud/contract'
import {
  CLOUD_FEATURE_KEYS,
  createBetterAuthAdapter,
  createCloudApp,
  createDefaultCloudPolicy,
  EntitlementOpenFeatureProvider,
  parseCloudServerConfig,
  StaticEntitlementSource,
  type CloudActor
} from '#cloud/server'
import { CloudMigrationProvider } from '#cloud/server/db/migrate'
import { Migrator } from 'kysely/migration'

/*
 * A team file's live room moves to room protocol 2 when an editor on 2 opens it, unless
 * the deployment keeps 2 off; from then on, editors on 1, which send no room protocol, are refused
 * the file, its room, and writes to it.
 */

const base = {
  deployment: 'self-hosted',
  publicURL: 'http://localhost:8787',
  databaseURL: 'postgresql://test:test@localhost/test',
  authSecret: 'integration-test-secret-at-least-32-characters',
  s3Endpoint: 'http://localhost:9000',
  s3Region: 'us-east-1',
  s3Bucket: 'documents',
  s3AccessKeyId: 'access-key',
  s3SecretAccessKey: 'secret-key'
} as const

const people = {
  alice: { userId: 'alice', email: 'alice@example.com', name: 'Alice' },
  bob: { userId: 'bob', email: 'bob@example.com', name: 'Bob' },
  carol: { userId: 'carol', email: 'carol@example.com', name: 'Carol' },
  outsider: { userId: 'outsider', email: 'outsider@example.com', name: 'Outsider' }
} satisfies Record<string, CloudActor>
type Person = keyof typeof people

const FILE_BYTES = 128
const DAY_MS = 24 * 60 * 60_000
const OUTDATED = { status: 426, code: 'room_protocol_outdated' }
const UNAVAILABLE = { status: 409, code: 'room_protocol_unavailable' }

/** A checksum of its own for each save, as different files have. */
function checksumOf(index: number): string {
  return `${String.fromCharCode(65 + index).repeat(43)}=`
}

/**
 * A workspace of Alice's, its administrator, where Bob and Carol edit, with one file saved once,
 * served with `roomProtocolV2` as `enabled` says, its files waiting for older editors as `wait`
 * says. `ended` lists the documents whose live rooms the server ended.
 */
async function server({ enabled = true, wait = false } = {}) {
  const runtime = await createCloudTestDatabase()
  const objects = createMemoryObjectStore()
  const config = parseCloudServerConfig({ ...base, roomProtocolV2: enabled })
  const ended: string[] = []
  const app = createCloudApp({
    roomProtocolWaitsForEditors: wait,
    onDocumentRestored: (documentId) => ended.push(documentId),
    config,
    database: runtime.database,
    auth: createBetterAuthAdapter(config, runtime.database),
    objects: objects.store,
    // Tickets need the collaboration entitlement, share links the links and guest ones.
    policy: createDefaultCloudPolicy(
      new EntitlementOpenFeatureProvider(
        new StaticEntitlementSource({
          [CLOUD_FEATURE_KEYS.links]: true,
          [CLOUD_FEATURE_KEYS.guestView]: true,
          [CLOUD_FEATURE_KEYS.guestEdit]: true,
          [CLOUD_FEATURE_KEYS.collaboration]: true
        })
      )
    ),
    resolveSession: async (request) => {
      const name = (request.headers.get('x-test-person') ?? 'alice') as Person
      return people[name]
    }
  })
  /** The API as `person`, from an editor on room protocol `protocol`; 1 sends none. */
  const as = (person: Person, protocol: 1 | 2 = 2) =>
    contractClient(app, {
      'x-test-person': person,
      ...(protocol > 1 && { [ROOM_PROTOCOL_HEADER]: String(protocol) })
    })
  const alice = as('alice')
  const { workspace } = await alice.workspaces.create({ body: { name: 'Studio' } })
  const workspaceId = workspace.id
  await runtime.database
    .insertInto('workspaceMember')
    .values([
      { workspaceId, userId: 'bob', role: 'editor' },
      { workspaceId, userId: 'carol', role: 'editor' }
    ])
    .execute()
  // A project's file, which the team's editors edit.
  const { team } = await alice.teams.createTeam({
    params: { workspaceId },
    body: { name: 'Brand', visibility: 'open' }
  })
  const { project } = await alice.teams.createProject({
    params: { teamId: team.id },
    body: { name: 'Posters' }
  })
  for (const userId of ['bob', 'carol']) {
    await alice.teams.putTeamMember({
      params: { teamId: team.id, userId },
      body: { role: 'editor' }
    })
  }
  const { document } = await alice.documents.create({
    params: { workspaceId },
    body: { name: 'Poster', projectId: project.id }
  })
  const documentId = document.id
  let saves = 0

  /** Starts a save of the file as `person` on `protocol`: the upload it commits. */
  async function startSave(person: Person, protocol: 1 | 2 = 2) {
    const api = as(person, protocol)
    const current = await runtime.database
      .selectFrom('document')
      .select('currentRevisionId')
      .where('id', '=', documentId)
      .executeTakeFirstOrThrow()
    const checksum = checksumOf(saves++)
    const upload = await api.documents.createUpload({
      params: { documentId },
      body: {
        baseRevisionId: current.currentRevisionId,
        byteSize: FILE_BYTES,
        checksum,
        contentType: 'application/octet-stream'
      }
    })
    const row = await runtime.database
      .selectFrom('upload')
      .select('objectKey')
      .where('id', '=', upload.id)
      .executeTakeFirstOrThrow()
    objects.put(row.objectKey, {
      byteSize: FILE_BYTES,
      checksum,
      checksumVerification: 'native',
      contentType: 'application/octet-stream'
    })
    return { uploadId: upload.id, checksum }
  }

  /** Saves the file as `person` on `protocol`: the revision and the checksum of its file. */
  async function save(person: Person = 'alice', protocol: 1 | 2 = 2) {
    const { uploadId, checksum } = await startSave(person, protocol)
    const committed = await as(person, protocol).documents.commitUpload({
      params: { uploadId },
      body: { checksum }
    })
    const revisionId = committed.document.currentRevisionId
    if (!revisionId) throw new Error('The save left no revision')
    return { revisionId, checksum }
  }

  /** Makes every editor the workspace saw so far older than the readiness window. */
  async function age(days: number) {
    await runtime.database
      .updateTable('workspaceRoomClient')
      .set({ lastSeenAt: new Date(Date.now() - days * DAY_MS) })
      .where('workspaceId', '=', workspaceId)
      .execute()
  }

  const first = await save()
  return { runtime, as, workspaceId, documentId, first, startSave, save, age, ended }
}

type Server = Awaited<ReturnType<typeof server>>

/** Moves the file to protocol 2, as Alice's editor does after saving the room's document. */
async function moveToTwo(context: Server) {
  const { revisionId } = await context.save()
  return context.as('alice').roomProtocol.upgrade({
    params: { documentId: context.documentId },
    body: { roomProtocol: 2, revisionId }
  })
}

/** Each test drives a server through many requests, on PGlite. */
const SLOW = { timeout: 30_000 }

describe('room protocols', () => {
  test(
    'files stay on protocol 1 while the deployment keeps protocol 2 off',
    async () => {
      const context = await server({ enabled: false })
      try {
        const { documentId, first } = context
        const { ticket } = await context.as('alice').sharing.collaborationTicket({
          params: { documentId }
        })
        expect(ticket.roomProtocol).toBe(1)
        expect(ticket.roomProtocolUpgrade).toBe(false)
        expect(
          await outcome(
            context.as('alice').roomProtocol.upgrade({
              params: { documentId },
              body: { roomProtocol: 2, revisionId: first.revisionId }
            })
          )
        ).toEqual(UNAVAILABLE)
      } finally {
        await context.runtime.close()
      }
    },
    SLOW
  )

  test(
    'a file moves to protocol 2 when an editor on 2 opens it, and its old room ends',
    async () => {
      const context = await server()
      try {
        const { documentId } = context
        // Bob's editor on 1 doesn't hold the file back: the minimum editor version keeps it out.
        await context.as('bob', 1).documents.download({ params: { documentId } })
        const offered = await context.as('alice').sharing.collaborationTicket({
          params: { documentId }
        })
        expect(offered.ticket).toMatchObject({ roomProtocol: 1, roomProtocolUpgrade: true })
        expect(context.ended).toEqual([])
        expect(await moveToTwo(context)).toEqual({ roomProtocol: 2, roomEpoch: 1 })
        expect(context.ended).toEqual([documentId])
        // Asking again moves nothing and ends no room.
        expect(await moveToTwo(context)).toEqual({ roomProtocol: 2, roomEpoch: 1 })
        expect(context.ended).toEqual([documentId])
        const { ticket } = await context.as('alice').sharing.collaborationTicket({
          params: { documentId }
        })
        expect(ticket).toMatchObject({ roomProtocol: 2, roomProtocolUpgrade: false, roomEpoch: 1 })
      } finally {
        await context.runtime.close()
      }
    },
    SLOW
  )

  test(
    'waiting for editors, a file moves only once no editor on 1 opened the workspace lately',
    async () => {
      const context = await server({ wait: true })
      try {
        const { documentId } = context
        // Bob's editor sends no room protocol: it is on 1.
        await context.as('bob', 1).documents.download({ params: { documentId } })
        const held = await context.as('alice').sharing.collaborationTicket({
          params: { documentId }
        })
        expect(held.ticket.roomProtocolUpgrade).toBe(false)
        expect(await outcome(moveToTwo(context))).toEqual(UNAVAILABLE)

        await context.age(15)
        const offered = await context.as('alice').sharing.collaborationTicket({
          params: { documentId }
        })
        expect(offered.ticket).toMatchObject({ roomProtocol: 1, roomProtocolUpgrade: true })
        expect(await moveToTwo(context)).toEqual({ roomProtocol: 2, roomEpoch: 1 })
      } finally {
        await context.runtime.close()
      }
    },
    SLOW
  )

  test(
    'a move needs the editor to have saved the file last',
    async () => {
      const context = await server()
      try {
        const { documentId, first } = context
        await context.save('bob')
        expect(
          await outcome(
            context.as('alice').roomProtocol.upgrade({
              params: { documentId },
              body: { roomProtocol: 2, revisionId: first.revisionId }
            })
          )
        ).toEqual({ status: 409, code: 'revision_conflict' })
        // An editor on 1 can't ask for the move, and asking twice moves the file once.
        expect(
          await outcome(
            context.as('alice', 1).roomProtocol.upgrade({
              params: { documentId },
              body: { roomProtocol: 2, revisionId: first.revisionId }
            })
          )
        ).toEqual(UNAVAILABLE)
        expect(await moveToTwo(context)).toEqual({ roomProtocol: 2, roomEpoch: 1 })
        expect(
          await context.as('alice').roomProtocol.upgrade({
            params: { documentId },
            body: { roomProtocol: 2, revisionId: first.revisionId }
          })
        ).toEqual({ roomProtocol: 2, roomEpoch: 1 })
      } finally {
        await context.runtime.close()
      }
    },
    SLOW
  )

  test(
    'editors on 1 are refused a file on 2: opening it, its room, saving, and restoring',
    async () => {
      const context = await server()
      try {
        const { documentId } = context
        const { id: versionId } = (
          await context.as('alice').versions.save({ params: { documentId }, body: { name: 'One' } })
        ).version
        // A save Bob's editor started before the move.
        const started = await context.startSave('bob', 1)
        await context.as('bob', 1).documents.download({ params: { documentId } })
        await context.age(15)
        await moveToTwo(context)

        const bob = context.as('bob', 1)
        expect(await outcome(bob.documents.download({ params: { documentId } }))).toEqual(OUTDATED)
        expect(await outcome(bob.sharing.collaborationTicket({ params: { documentId } }))).toEqual(
          OUTDATED
        )
        expect(
          await outcome(
            bob.documents.createUpload({
              params: { documentId },
              body: {
                baseRevisionId: null,
                byteSize: FILE_BYTES,
                checksum: checksumOf(9),
                contentType: 'application/octet-stream'
              }
            })
          )
        ).toEqual(OUTDATED)
        expect(
          await outcome(
            bob.documents.commitUpload({
              params: { uploadId: started.uploadId },
              body: { checksum: started.checksum }
            })
          )
        ).toEqual(OUTDATED)
        expect(await outcome(bob.versions.restore({ params: { documentId, versionId } }))).toEqual(
          OUTDATED
        )
        // Reading what the file was is no write: old versions still download.
        expect(await outcome(bob.versions.download({ params: { documentId, versionId } }))).toBe(
          'ok'
        )

        const carol = context.as('carol')
        const download = await carol.documents.download({ params: { documentId } })
        expect(download.document.roomProtocol).toBe(2)
        const { ticket } = await carol.sharing.collaborationTicket({ params: { documentId } })
        expect(ticket).toMatchObject({ roomProtocol: 2, roomEpoch: 1, roomProtocolUpgrade: false })
        expect(await outcome(context.save('carol'))).toBe('ok')

        // A person who can't read the file learns nothing of its room from a write.
        expect(
          await outcome(
            context.as('outsider', 1).documents.createUpload({
              params: { documentId },
              body: {
                baseRevisionId: null,
                byteSize: FILE_BYTES,
                checksum: checksumOf(10),
                contentType: 'application/octet-stream'
              }
            })
          )
        ).toEqual({ status: 404, code: 'not_found' })
      } finally {
        await context.runtime.close()
      }
    },
    SLOW
  )

  test(
    'guests on 1 are refused a file on 2 through its link',
    async () => {
      const context = await server()
      try {
        const { documentId } = context
        const link = await context.as('alice').sharing.createShare({
          params: { documentId },
          body: { permission: 'edit' }
        })
        const guest = { secret: link.secret, guestName: 'Guest', guestId: 'guest-identity-0001' }
        await context.age(15)
        await moveToTwo(context)

        const old = context.as('outsider', 1)
        expect(
          await outcome(
            old.publicSharing.document({ params: { shareId: link.share.id }, body: guest })
          )
        ).toEqual(OUTDATED)
        expect(
          await outcome(
            old.publicSharing.collaborationTicket({
              params: { shareId: link.share.id },
              body: guest
            })
          )
        ).toEqual(OUTDATED)

        const current = context.as('outsider')
        const shared = await current.publicSharing.document({
          params: { shareId: link.share.id },
          body: guest
        })
        expect(shared.document.roomProtocol).toBe(2)
        const { ticket } = await current.publicSharing.collaborationTicket({
          params: { shareId: link.share.id },
          body: guest
        })
        expect(ticket.roomProtocol).toBe(2)
      } finally {
        await context.runtime.close()
      }
    },
    SLOW
  )

  test(
    'an administrator lets a workspace move although editors on 1 opened it, in the audit log',
    async () => {
      const context = await server({ wait: true })
      try {
        const { documentId, workspaceId } = context
        await context.as('bob', 1).documents.download({ params: { documentId } })
        expect(
          await outcome(context.as('bob').roomProtocol.ready({ params: { workspaceId } }))
        ).toEqual({ status: 403, code: 'forbidden' })
        expect(
          await outcome(context.as('outsider').roomProtocol.ready({ params: { workspaceId } }))
        ).toEqual({ status: 404, code: 'not_found' })

        const { readyAt } = await context
          .as('alice')
          .roomProtocol.ready({ params: { workspaceId } })
        expect(Number.isNaN(Date.parse(readyAt))).toBe(false)
        const offered = await context.as('alice').sharing.collaborationTicket({
          params: { documentId }
        })
        expect(offered.ticket.roomProtocolUpgrade).toBe(true)

        // The log names it to editors that know the action, and leaves it out for older ones.
        const log = await context.as('alice').teams.audit({ params: { workspaceId }, query: {} })
        expect(log.events.map((event) => event.action)).toContain('room_protocol.readied')
        const older = await context
          .as('alice', 1)
          .teams.audit({ params: { workspaceId }, query: {} })
        expect(older.events.map((event) => event.action)).not.toContain('room_protocol.readied')

        // An editor on 1 seen afterwards holds the workspace back again.
        await context.runtime.database
          .updateTable('workspace')
          .set({ roomProtocolReadyAt: new Date(Date.now() - 60_000) })
          .where('id', '=', workspaceId)
          .execute()
        await context.as('carol', 1).documents.download({ params: { documentId } })
        expect(await outcome(moveToTwo(context))).toEqual(UNAVAILABLE)
      } finally {
        await context.runtime.close()
      }
    },
    SLOW
  )

  test(
    'a stored revision reads by its checksum, for whoever may read the file',
    async () => {
      const context = await server()
      try {
        const { documentId, first } = context
        const second = await context.save('bob')
        const read = (person: Person, checksum: string) =>
          context.as(person).roomProtocol.revisionByChecksum({
            params: { documentId, checksum: checksumForURL(checksum) }
          })

        expect((await read('carol', first.checksum)).document.revisionId).toBe(first.revisionId)
        expect((await read('alice', second.checksum)).document).toMatchObject({
          revisionId: second.revisionId,
          checksum: second.checksum,
          byteSize: FILE_BYTES
        })
        expect(await outcome(read('alice', checksumOf(20)))).toEqual({
          status: 404,
          code: 'not_found'
        })
        expect(await outcome(read('outsider', first.checksum))).toEqual({
          status: 404,
          code: 'not_found'
        })
      } finally {
        await context.runtime.close()
      }
    },
    SLOW
  )

  test(
    'migration 033 rolls back only while every file is on protocol 1',
    async () => {
      const context = await server()
      try {
        const migrator = new Migrator({
          db: context.runtime.database,
          provider: new CloudMigrationProvider()
        })
        await context.age(15)
        await moveToTwo(context)
        const refused = await migrator.migrateTo('032_comment_permission')
        expect(String(refused.error)).toContain('room protocol 2')

        await context.runtime.database
          .updateTable('document')
          .set({ roomProtocol: 1 })
          .where('id', '=', context.documentId)
          .execute()
        expect((await migrator.migrateTo('032_comment_permission')).error).toBeUndefined()
        expect((await migrator.migrateToLatest()).error).toBeUndefined()
      } finally {
        await context.runtime.close()
      }
    },
    SLOW
  )
})
