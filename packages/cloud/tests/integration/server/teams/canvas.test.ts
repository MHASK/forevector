/** Forevector: canvas projects stored, listed, shared, and saved like every other document. */
import { describe, expect, test } from 'bun:test'

import { outcome } from '#cloud-tests/helpers/contract'
import { saveDocument } from '#cloud-tests/helpers/save'
import { FORBIDDEN, NOT_FOUND, within } from '#cloud-tests/helpers/teams'
import type { CloudActor } from '#cloud/server'
import { fromUint8Array } from 'js-base64'

const WRONG_KIND = { status: 422, code: 'wrong_document_kind' }

async function sha256(bytes: Uint8Array): Promise<string> {
  return fromUint8Array(
    new Uint8Array(await crypto.subtle.digest('SHA-256', Uint8Array.from(bytes)))
  )
}

type Studio = Parameters<Parameters<typeof within>[0]>[0]

/**
 * Saves a canvas bundle as the canvas adapter does: its asset as one of the workspace's images,
 * then the bundle, committed as a canvas. Answers the revision.
 */
async function saveCanvas(
  context: Studio,
  who: CloudActor,
  documentId: string,
  baseRevisionId: string | null,
  label: string,
  kind: 'canvas' | 'design' = 'canvas'
): Promise<string> {
  const { as, database, objects } = context
  const asset = new TextEncoder().encode(`asset ${label}`)
  const assetChecksum = await sha256(asset)
  const offers = await as(who).documents.requestImageUploads({
    params: { documentId },
    body: { images: [{ checksum: assetChecksum, byteSize: asset.byteLength }] }
  })
  for (const offer of offers.uploads) {
    const row = await database
      .selectFrom('upload')
      .select('objectKey')
      .where('id', '=', offer.uploadId)
      .executeTakeFirstOrThrow()
    await objects.write({
      key: row.objectKey,
      bytes: asset,
      checksum: assetChecksum,
      contentType: 'application/octet-stream'
    })
  }
  if (offers.uploads.length > 0) {
    await as(who).documents.commitImageUploads({
      params: { documentId },
      body: {
        uploads: offers.uploads.map(({ uploadId }) => ({ uploadId, checksum: assetChecksum }))
      }
    })
  }
  const bundle = new TextEncoder().encode(
    JSON.stringify({ format: 'forevector-canvas', version: 1, label })
  )
  const checksum = await sha256(bundle)
  const upload = await as(who).documents.createUpload({
    params: { documentId },
    body: {
      baseRevisionId,
      byteSize: bundle.byteLength,
      checksum,
      contentType: 'application/octet-stream'
    }
  })
  const row = await database
    .selectFrom('upload')
    .select('objectKey')
    .where('id', '=', upload.id)
    .executeTakeFirstOrThrow()
  await objects.write({
    key: row.objectKey,
    bytes: bundle,
    checksum,
    contentType: 'application/octet-stream'
  })
  const committed = await as(who).documents.commitUpload({
    params: { uploadId: upload.id },
    body: { checksum, kind, images: [{ name: 'logo.png', checksum: assetChecksum }] }
  })
  const revision = committed.document.currentRevisionId
  if (!revision) throw new Error('The save left no revision')
  return revision
}

describe('canvas projects', () => {
  test('are filed in a project and listed with their kind', () =>
    within(async (context) => {
      const { as, alice, bob, workspaceId } = context
      const { team } = await as(alice).teams.createTeam({
        params: { workspaceId },
        body: { name: 'Web', visibility: 'open' }
      })
      const { project } = await as(alice).teams.createProject({
        params: { teamId: team.id },
        body: { name: 'Landing' }
      })
      const { document } = await as(alice).documents.create({
        params: { workspaceId },
        body: { name: 'Hero', kind: 'canvas', projectId: project.id }
      })
      expect(document).toMatchObject({ kind: 'canvas', projectId: project.id })

      const revision = await saveCanvas(context, alice, document.id, null, 'first')
      const { documents } = await as(bob).documents.list({ params: { workspaceId } })
      expect(documents).toEqual([
        expect.objectContaining({
          id: document.id,
          kind: 'canvas',
          projectId: project.id,
          currentRevisionId: revision
        })
      ])

      // The bundle downloads with its asset, as a `.fig` file does with its images.
      const { document: download } = await as(bob).documents.download({
        params: { documentId: document.id }
      })
      expect(download.revisionId).toBe(revision)
      expect(download.document.kind).toBe('canvas')
      expect(download.images).toEqual([expect.objectContaining({ name: 'logo.png' })])

      // Moving it between projects keeps it a canvas.
      const { project: other } = await as(alice).teams.createProject({
        params: { teamId: team.id },
        body: { name: 'Docs' }
      })
      await as(alice).teams.moveDocument({
        params: { documentId: document.id },
        body: { projectId: other.id }
      })
      const summary = await as(alice).documents.summary({ params: { documentId: document.id } })
      expect(summary.document).toMatchObject({ kind: 'canvas', projectId: other.id })
    }))

  test('never turn into designs, nor designs into canvases', () =>
    within(async (context) => {
      const { as, alice, workspaceId, document } = context
      const { document: canvas } = await as(alice).documents.create({
        params: { workspaceId },
        body: { name: 'Board', kind: 'canvas' }
      })
      const first = await saveCanvas(context, alice, canvas.id, null, 'one')
      expect(await outcome(saveCanvas(context, alice, canvas.id, first, 'two', 'design'))).toEqual(
        WRONG_KIND
      )

      const design = await document(alice, 'Poster')
      expect(await outcome(saveCanvas(context, alice, design, null, 'one'))).toEqual(WRONG_KIND)
      // A design keeps saving as a design.
      const saver = { api: as(alice), database: context.database, objects: context.objects }
      expect(await saveDocument(saver, design, null, 'poster')).toEqual(expect.any(String))
    }))

  test('let viewers open them and join their room, but never save', () =>
    within(async (context) => {
      const { as, alice, vic, outsider, workspaceId } = context
      const { document: canvas } = await as(alice).documents.create({
        params: { workspaceId },
        body: { name: 'Flows', kind: 'canvas' }
      })
      const revision = await saveCanvas(context, alice, canvas.id, null, 'one')

      // A viewer of the workspace reads the canvas and its room, as a viewer.
      expect(
        (await as(vic).documents.download({ params: { documentId: canvas.id } })).document
          .revisionId
      ).toBe(revision)
      const { ticket } = await as(vic).sharing.collaborationTicket({
        params: { documentId: canvas.id }
      })
      // Forevector: a workspace viewer views and comments, and never edits.
      expect(ticket).toMatchObject({
        documentId: canvas.id,
        roomId: expect.stringContaining(canvas.id),
        permission: 'comment'
      })
      expect(await outcome(saveCanvas(context, vic, canvas.id, revision, 'vandal'))).toEqual(
        FORBIDDEN
      )

      // Someone outside the workspace sees nothing until it is shared with them, then views it.
      expect(
        await outcome(as(outsider).documents.summary({ params: { documentId: canvas.id } }))
      ).toEqual(NOT_FOUND)
      // Through the share dialog's invitation, as every grant starts.
      const invited = await as(alice).sharing.createInvitation({
        params: { documentId: canvas.id },
        body: { email: outsider.email, permission: 'view' }
      })
      await as(outsider).sharing.acceptInvitation({
        params: { invitationId: invited.invitation.id },
        body: { token: invited.token }
      })
      expect(
        (await as(outsider).documents.access({ params: { documentId: canvas.id } })).access
      ).toMatchObject({ permission: 'view', canManageSharing: false })
      expect(await outcome(saveCanvas(context, outsider, canvas.id, revision, 'x'))).toEqual(
        FORBIDDEN
      )

      // Given edit, they save, and the room lets them write.
      await as(alice).sharing.putGrant({
        params: { documentId: canvas.id, userId: outsider.userId },
        body: { permission: 'edit' }
      })
      const next = await saveCanvas(context, outsider, canvas.id, revision, 'two')
      expect(next).not.toBe(revision)
      const { ticket: editing } = await as(outsider).sharing.collaborationTicket({
        params: { documentId: canvas.id }
      })
      expect(editing).toMatchObject({ permission: 'edit' })
    }))

  test('a save on top of an older revision conflicts, so the saver decides', () =>
    within(async (context) => {
      const { as, alice, bob, workspaceId } = context
      const { document: canvas } = await as(alice).documents.create({
        params: { workspaceId },
        body: { name: 'Race', kind: 'canvas' }
      })
      const first = await saveCanvas(context, alice, canvas.id, null, 'one')
      await saveCanvas(context, bob, canvas.id, first, 'bob')
      expect(await outcome(saveCanvas(context, alice, canvas.id, first, 'alice'))).toEqual({
        status: 409,
        code: 'revision_conflict'
      })
    }))
})
