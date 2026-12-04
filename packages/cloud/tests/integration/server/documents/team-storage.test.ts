import { describe, expect, test } from 'bun:test'

import { contractClient, outcome } from '#cloud-tests/helpers/contract'
import { createCloudTestDatabase } from '#cloud-tests/helpers/database'
import { createMemoryObjectStore } from '#cloud-tests/helpers/objects'
import {
  createBetterAuthAdapter,
  createCloudApp,
  createCollaborationStateStore,
  createCollaborationTicketService,
  createDocumentSharingService,
  parseCloudServerConfig,
  type CloudActor,
  type ObjectStore
} from '#cloud/server'
import { readOnlyCollaborationStateStore } from '#cloud/server/documents/storage'
import { testClient } from 'hono/testing'
import * as v from 'valibot'

/*
 * Forevector: a server that stores no team files only coordinates. What it stored while storage was
 * on stays readable, and nothing new is written: no document, revision, version, image, upload,
 * object, or room state.
 */

const base = {
  deployment: 'self-hosted',
  publicURL: 'http://localhost:8787',
  databaseURL: 'postgresql://test:test@localhost/test',
  authSecret: 'integration-test-secret-at-least-32-characters',
  s3Endpoint: 'http://localhost:9000',
  s3Region: 'us-east-1',
  s3Bucket: 'tomadora',
  s3AccessKeyId: 'tomadora',
  s3SecretAccessKey: 'tomadora-secret'
} as const
const storing = parseCloudServerConfig(base)
const coordinating = parseCloudServerConfig({ ...base, teamFileStorage: false })

const alice: CloudActor = { userId: 'alice', email: 'alice@example.com', name: 'Alice' }
const FILE_BYTES = 128
const checksum = 'A'.repeat(43) + '='

const CONTENT_TABLES = [
  'document',
  'documentRevision',
  'documentVersion',
  'storageObject',
  'upload',
  'revisionImage',
  'workspaceImage',
  'documentRoomSnapshot',
  'documentRoomUpdate'
] as const

/**
 * A database and object store a server filled while it stored team files: a workspace, a document
 * with a saved revision, a named version, and a live room's saved state. Then the same server,
 * upgraded to store none.
 */
async function upgradedServer() {
  const runtime = await createCloudTestDatabase()
  const objects = createMemoryObjectStore()
  // Every object the server writes or offers an upload for.
  const written: string[] = []
  const store: ObjectStore = {
    ...objects.store,
    write: async (input) => {
      written.push(input.key)
      return objects.store.write(input)
    },
    createUpload: async (input) => {
      written.push(input.key)
      return objects.store.createUpload(input)
    }
  }
  const app = (config: typeof storing) =>
    createCloudApp({
      config,
      database: runtime.database,
      auth: createBetterAuthAdapter(config, runtime.database),
      objects: store,
      resolveSession: async () => alice
    })
  const before = contractClient(app(storing))
  const workspace = await before.workspaces.create({ body: { name: 'Studio' } })
  const workspaceId = workspace.workspace.id
  const created = await before.documents.create({
    params: { workspaceId },
    body: { name: 'Poster' }
  })
  const documentId = created.document.id
  const upload = await before.documents.createUpload({
    params: { documentId },
    body: {
      baseRevisionId: null,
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
  const committed = await before.documents.commitUpload({
    params: { uploadId: upload.id },
    body: { checksum }
  })
  const revisionId = committed.document.currentRevisionId
  if (!revisionId) throw new Error('The save left no revision')
  const named = await before.versions.save({
    params: { documentId },
    body: { name: 'Hand-off' }
  })
  const rooms = createCollaborationStateStore(runtime.database, store)
  const room = { documentId, roomEpoch: 0 }
  await rooms.compact(room, 0, Uint8Array.from([1]))
  await rooms.append(room, 1, Uint8Array.from([2]))

  const upgraded = app(coordinating)

  /** How many rows each content table holds, and how many objects were written. */
  async function stored() {
    const rows: Record<string, number> = {}
    for (const table of CONTENT_TABLES) {
      const { count } = await runtime.database
        .selectFrom(table)
        .select((eb) => eb.fn.countAll<number>().as('count'))
        .executeTakeFirstOrThrow()
      rows[table] = Number(count)
    }
    return { rows, objects: written.length }
  }

  return {
    runtime,
    objects,
    rooms,
    room,
    upgraded,
    api: contractClient(upgraded),
    workspaceId,
    documentId,
    revisionId,
    versionId: named.version.id,
    stored
  }
}

describe('team file storage off', () => {
  test('advertises that the server stores no team files', async () => {
    const context = await upgradedServer()
    try {
      const response = await testClient(context.upgraded)['.well-known'].tomadora.$get()
      const discovery = v.parse(
        v.object({ capabilities: v.object({ teamFileStorage: v.boolean() }) }),
        await response.json()
      )
      expect(discovery.capabilities.teamFileStorage).toBe(false)
    } finally {
      await context.runtime.close()
    }
  })

  test('keeps what it stored before readable', async () => {
    const context = await upgradedServer()
    try {
      const { documents } = await context.api.documents.list({
        params: { workspaceId: context.workspaceId }
      })
      expect(documents).toMatchObject([
        { id: context.documentId, name: 'Poster', currentRevisionId: context.revisionId }
      ])
      expect(
        await context.api.documents.download({ params: { documentId: context.documentId } })
      ).toMatchObject({ document: { revisionId: context.revisionId, download: { method: 'GET' } } })
      const history = await context.api.versions.list({
        params: { documentId: context.documentId },
        query: {}
      })
      expect(history.versions.map((version) => version.id)).toContain(context.versionId)
      expect(
        await outcome(
          context.api.versions.download({
            params: { documentId: context.documentId, versionId: context.versionId }
          })
        )
      ).toBe('ok')
      // A room opened on it starts from what the relay saved before.
      const saved = await readOnlyCollaborationStateStore(context.rooms).load(context.room)
      expect(saved).not.toBeNull()
    } finally {
      await context.runtime.close()
    }
  })

  test('refuses every new write of a team file, and stores nothing', async () => {
    const context = await upgradedServer()
    try {
      const before = await context.stored()
      const refused = { status: 409, code: 'team_storage_off' }
      const { api, documentId, workspaceId, versionId, revisionId } = context
      expect(
        await outcome(api.documents.create({ params: { workspaceId }, body: { name: 'New' } }))
      ).toEqual(refused)
      expect(
        await outcome(
          api.documents.createUpload({
            params: { documentId },
            body: {
              baseRevisionId: revisionId,
              byteSize: FILE_BYTES,
              checksum,
              contentType: 'application/octet-stream'
            }
          })
        )
      ).toEqual(refused)
      expect(
        await outcome(
          api.documents.requestImageUploads({
            params: { documentId },
            body: { images: [{ checksum, byteSize: FILE_BYTES }] }
          })
        )
      ).toEqual(refused)
      expect(
        await outcome(api.versions.save({ params: { documentId }, body: { name: 'Later' } }))
      ).toEqual(refused)
      expect(await outcome(api.versions.restore({ params: { documentId, versionId } }))).toEqual(
        refused
      )
      expect(
        await outcome(
          api.versions.duplicate({ params: { documentId, versionId }, body: { name: 'Copy' } })
        )
      ).toEqual(refused)
      expect(
        await outcome(
          api.libraries.createUpload({
            params: { documentId },
            body: { byteSize: FILE_BYTES, checksum, contentType: 'application/json' }
          })
        )
      ).toEqual(refused)

      // The relay's store saves nothing a room sends.
      const rooms = readOnlyCollaborationStateStore(context.rooms)
      await rooms.append(context.room, 2, Uint8Array.from([3]))
      await rooms.compact(context.room, 2, Uint8Array.from([4]))

      expect(await context.stored()).toEqual(before)
    } finally {
      await context.runtime.close()
    }
  })

  test('still coordinates: teams are made, and members of its files meet', async () => {
    const context = await upgradedServer()
    try {
      const team = await context.api.workspaces.create({ body: { name: 'Second' } })
      expect(team.workspace.name).toBe('Second')
      // Its room tickets only view, so a room on a file it kept takes no edits.
      const tickets = createCollaborationTicketService({
        database: context.runtime.database,
        sharing: createDocumentSharingService(context.runtime.database),
        authSecret: coordinating.authSecret,
        teamFileStorage: false
      })
      expect(await tickets.issueUserTicket(alice, context.documentId)).toMatchObject({
        permission: 'view'
      })
      const storingTickets = createCollaborationTicketService({
        database: context.runtime.database,
        sharing: createDocumentSharingService(context.runtime.database),
        authSecret: storing.authSecret
      })
      expect(await storingTickets.issueUserTicket(alice, context.documentId)).toMatchObject({
        permission: 'edit'
      })
    } finally {
      await context.runtime.close()
    }
  })
})
