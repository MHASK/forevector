import { describe, expect, test } from 'bun:test'

import { cloudDiscoveryFromConfig, parseCloudDeploymentTOML } from '#cloud/server'

// Forevector: a deployment coordinates only, storing no team files, unless it turns storage on.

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
bucket = "tomadora"
`

const environment = {
  DATABASE_URL: 'postgresql://user:password@database/tomadora',
  BETTER_AUTH_SECRET: 'auth-secret-at-least-32-characters-long',
  S3_ACCESS_KEY_ID: 'access-key',
  S3_SECRET_ACCESS_KEY: 'secret-key'
}

function withDocuments(table: string) {
  return parseCloudDeploymentTOML(`${source}\n[documents]\n${table}\n`, environment)
}

describe('team file storage', () => {
  test('is off unless the deployment turns it on', () => {
    const coordinating = parseCloudDeploymentTOML(source, environment)
    expect(coordinating.teamFileStorage).toBe(false)
    expect(cloudDiscoveryFromConfig(coordinating).capabilities.teamFileStorage).toBe(false)
    expect(withDocuments('team_file_storage = "off"').teamFileStorage).toBe(false)
  })

  test('is on where the deployment says so', () => {
    const storing = withDocuments('team_file_storage = "on"')
    expect(storing.teamFileStorage).toBe(true)
    expect(cloudDiscoveryFromConfig(storing).capabilities.teamFileStorage).toBe(true)
  })

  test('takes only on or off', () => {
    expect(() => withDocuments('team_file_storage = "yes"')).toThrow()
    expect(() => withDocuments('team_file_storage = true')).toThrow()
  })
})
