import { describe, expect, test } from 'bun:test'

import { readRoomProtocolHeader } from '#cloud/contract'
import { cloudDiscoveryFromConfig, parseCloudDeploymentTOML } from '#cloud/server'

// A deployment moves team files to room protocol 2 unless it turns that off.

const source = `
schema_version = 2

[deployment]
mode = "self-hosted"
public_url = "https://cloud.example.com"

[authentication]

[email]
transport = "none"

[object_storage]
endpoint = "https://objects.example.com"
region = "us-east-1"
bucket = "documents"
`

const environment = {
  DATABASE_URL: 'postgresql://user:password@database/documents',
  BETTER_AUTH_SECRET: 'auth-secret-at-least-32-characters-long',
  S3_ACCESS_KEY_ID: 'access-key',
  S3_SECRET_ACCESS_KEY: 'secret-key'
}

function withCollaboration(table: string) {
  return parseCloudDeploymentTOML(`${source}\n[collaboration]\n${table}\n`, environment)
}

describe('room protocol 2', () => {
  test('is on unless the deployment turns it off', () => {
    const on = parseCloudDeploymentTOML(source, environment)
    expect(on.roomProtocolV2).toBe(true)
    expect(cloudDiscoveryFromConfig(on).capabilities.roomProtocol).toBe(2)
    expect(withCollaboration('room_protocol_v2 = "on"').roomProtocolV2).toBe(true)
  })

  test('is off where the deployment says so', () => {
    const off = withCollaboration('room_protocol_v2 = "off"')
    expect(off.roomProtocolV2).toBe(false)
    expect(cloudDiscoveryFromConfig(off).capabilities.roomProtocol).toBe(1)
  })

  test('takes only on or off', () => {
    expect(() => withCollaboration('room_protocol_v2 = "yes"')).toThrow()
    expect(() => withCollaboration('room_protocol_v2 = true')).toThrow()
  })
})

describe('the room protocol an editor names', () => {
  test('is 1 when it names none or one the server cannot read', () => {
    for (const value of [undefined, null, '', 'two', '-2', '2.5', '0']) {
      expect(readRoomProtocolHeader(value)).toBe(1)
    }
    expect(readRoomProtocolHeader('2')).toBe(2)
    expect(readRoomProtocolHeader(' 3 ')).toBe(3)
  })
})
