/** Forevector: the checksum metadata objects carry, under Tomadora's name and upstream's. */
import { afterEach, describe, expect, mock, spyOn, test } from 'bun:test'

import { createS3ObjectStore } from '#cloud/runtime/s3/objects'
import { parseCloudServerConfig } from '#cloud/server'
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { sha256 } from '@noble/hashes/sha2.js'
import { fromUint8Array } from 'js-base64'

const CHECKSUM = 'n4bQgYhMfWWaL+qgxVrQFaO/TxsrC4Is0V1sFbDwCgg='

const config = parseCloudServerConfig({
  deployment: 'self-hosted',
  publicURL: 'https://cloud.example.com',
  databaseURL: 'postgresql://user:password@database/tomadora',
  authSecret: 'auth-secret-at-least-32-characters-long',
  s3Endpoint: 'https://objects.example.com',
  s3Region: 'us-east-1',
  s3Bucket: 'tomadora',
  s3AccessKeyId: 'access-key',
  s3SecretAccessKey: 'secret-key',
  s3ChecksumVerification: 'metadata'
})

type SentCommand = { constructor: unknown; input: Record<string, unknown> }

/** Answers the store's S3 calls from `answer`, recording each command it sends. */
function stubS3(answer: (command: SentCommand) => unknown) {
  const sent: SentCommand[] = []
  const send = spyOn(S3Client.prototype, 'send')
  send.mockImplementation(async (command: SentCommand) => {
    sent.push(command)
    return answer(command)
  })
  return sent
}

afterEach(() => mock.restore())

describe('S3 object checksums', () => {
  test('are read from upstream’s metadata name when an object has no Tomadora one', async () => {
    for (const metadata of [{ 'tomadora-sha256': CHECKSUM }, { 'openpencil-sha256': CHECKSUM }]) {
      stubS3(() => ({
        ContentLength: 3,
        ContentType: 'application/octet-stream',
        Metadata: metadata
      }))
      expect(await createS3ObjectStore(config).head('documents/a')).toEqual({
        byteSize: 3,
        checksum: CHECKSUM,
        checksumVerification: 'metadata',
        contentType: 'application/octet-stream'
      })
    }
  })

  // Forevector: an upload past 32 MiB goes up in parts, which leave S3 no whole-object SHA-256.
  test('of a multipart object in native mode are read from metadata, as metadata verified', async () => {
    const native = parseCloudServerConfig({ ...config, s3ChecksumVerification: 'native' })
    const created = stubS3(() => ({ UploadId: 'upload' }))
    const multipart = await createS3ObjectStore(native).createUpload({
      key: 'documents/large',
      byteSize: 40 * 1024 * 1024,
      contentType: 'application/octet-stream',
      checksum: CHECKSUM,
      expiresAt: new Date(Date.now() + 60_000)
    })
    expect(multipart.kind).toBe('multipart')
    // Only the metadata records its checksum: the parts go up through presigned URLs without one.
    expect(created[0]?.input).toMatchObject({ Metadata: { 'tomadora-sha256': CHECKSUM } })
    expect(created[0]?.input.ChecksumAlgorithm).toBeUndefined()
    mock.restore()
    for (const parts of [{}, { ChecksumSHA256: 'cGFydHM=-3', ChecksumType: 'COMPOSITE' }]) {
      stubS3(() => ({
        ContentLength: 40 * 1024 * 1024,
        ContentType: 'application/octet-stream',
        Metadata: { 'tomadora-sha256': CHECKSUM },
        ...parts
      }))
      expect(await createS3ObjectStore(native).head('documents/large')).toEqual({
        byteSize: 40 * 1024 * 1024,
        checksum: CHECKSUM,
        checksumVerification: 'metadata',
        contentType: 'application/octet-stream'
      })
      mock.restore()
    }
    // A single upload's whole SHA-256 is still the one S3 verified.
    stubS3(() => ({
      ContentLength: 3,
      ContentType: 'application/octet-stream',
      Metadata: { 'tomadora-sha256': 'stale' },
      ChecksumSHA256: CHECKSUM,
      ChecksumType: 'FULL_OBJECT'
    }))
    expect(await createS3ObjectStore(native).head('documents/a')).toMatchObject({
      checksum: CHECKSUM,
      checksumVerification: 'native'
    })
  })

  test('are written under Tomadora’s metadata name', async () => {
    const sent = stubS3(() => ({}))
    const store = createS3ObjectStore(config)
    await store.write({
      key: 'documents/a',
      bytes: new Uint8Array([1, 2, 3]),
      contentType: 'application/octet-stream',
      checksum: CHECKSUM
    })
    expect(sent[0]?.input.Metadata).toEqual({ 'tomadora-sha256': CHECKSUM })
    const upload = await store.createUpload({
      key: 'documents/b',
      byteSize: 3,
      contentType: 'application/octet-stream',
      checksum: CHECKSUM,
      expiresAt: new Date(Date.now() + 60_000)
    })
    expect(upload.kind === 'single' && upload.headers).toMatchObject({
      'x-amz-meta-tomadora-sha256': CHECKSUM
    })
  })

  test('readiness writes a probe under Tomadora’s prefix and reads it back', async () => {
    let probe: Record<string, unknown> = {}
    const sent = stubS3((command) => {
      if (command instanceof PutObjectCommand) probe = command.input
      if (command instanceof HeadObjectCommand) {
        const body = probe.Body
        return {
          ContentLength: body instanceof Uint8Array ? body.byteLength : 0,
          Metadata: probe.Metadata
        }
      }
      return {}
    })
    expect(await createS3ObjectStore(config).checkReadiness()).toEqual({
      ok: true,
      checksumVerification: 'metadata'
    })
    expect(String(probe.Key)).toStartWith('.tomadora/readiness/')
    const body = probe.Body
    if (!(body instanceof Uint8Array)) throw new Error('The probe has no body')
    expect(new TextDecoder().decode(body)).toBe('tomadora-ready')
    expect(probe.Metadata).toEqual({ 'tomadora-sha256': fromUint8Array(sha256(body)) })
    // The probe is deleted again.
    expect(sent.at(-1)?.input.Key).toBe(probe.Key)
  })
})
