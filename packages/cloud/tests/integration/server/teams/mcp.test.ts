import { afterAll, beforeAll, describe, expect, test } from 'bun:test'

import {
  accountAuthenticationConfig,
  createAccountAuthenticationFixture,
  createVerifiedCredentialAccount,
  withCookie
} from '#cloud-tests/helpers/account-authentication'
import { contractClient } from '#cloud-tests/helpers/contract'
import { responseJSON } from '#cloud-tests/helpers/response'
import { cloudAccessTokenCreatedResponseSchema, cloudMCPResource } from '#cloud/contract'
import { parseCloudServerConfig } from '#cloud/server'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import * as v from 'valibot'

const config = parseCloudServerConfig({ ...accountAuthenticationConfig, oauthEnabled: true })
const resource = cloudMCPResource(config.publicURL)

const textSchema = v.object({
  content: v.tuple([v.object({ type: v.literal('text'), text: v.string() })])
})
const documentsSchema = v.object({ documents: v.array(v.object({ name: v.string() })) })

let fixture: Awaited<ReturnType<typeof createAccountAuthenticationFixture>>
let owner: { userId: string; sessionCookie: string }
let member: { userId: string; sessionCookie: string }
let workspaceId: string
let teamId: string
let memberToken: string

function api(person: { sessionCookie: string }) {
  return contractClient(fixture.app, withCookie(person.sessionCookie).headers)
}

/** The documents `list_documents` names, through an MCP client connected with `token`. */
async function listedOverMCP(token: string): Promise<string[]> {
  const client = new Client({ name: 'teams-test', version: '0.0.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(resource), {
      fetch: async (input, init) => fixture.app.fetch(new Request(input, init)),
      requestInit: { headers: { Authorization: `Bearer ${token}` } }
    })
  )
  try {
    const result = await client.callTool({
      name: 'list_documents',
      arguments: { workspace_id: workspaceId }
    })
    const text = v.parse(textSchema, result).content[0].text
    const { documents } = v.parse(v.pipe(v.string(), v.parseJson(), documentsSchema), text)
    return documents.map((document) => document.name).toSorted()
  } finally {
    await client.close()
  }
}

beforeAll(async () => {
  fixture = await createAccountAuthenticationFixture({ config })
  owner = await createVerifiedCredentialAccount(fixture, {
    email: 'owner@example.com',
    name: 'Owner',
    password: 'owner-password-long-enough',
    approved: true
  })
  member = await createVerifiedCredentialAccount(fixture, {
    email: 'member@example.com',
    name: 'Member',
    password: 'member-password-long-enough',
    approved: true
  })
  workspaceId = (await api(owner).workspaces.create({ body: { name: 'Studio', slug: 'studio' } }))
    .workspace.id
  await fixture.database
    .insertInto('workspaceMember')
    .values({ workspaceId, userId: member.userId, role: 'editor' })
    .execute()
  teamId = (
    await api(owner).teams.createTeam({
      params: { workspaceId },
      body: { name: 'Launch', visibility: 'secret' }
    })
  ).team.id
  const { project } = await api(owner).teams.createProject({
    params: { teamId },
    body: { name: 'Plans' }
  })
  await api(owner).documents.create({
    params: { workspaceId },
    body: { name: 'Roadmap', projectId: project.id }
  })
  await api(owner).documents.create({ params: { workspaceId }, body: { name: 'Sketch' } })
  const response = await fixture.client.api.account.tokens.create.$post(
    { json: { name: 'MCP', expiresInDays: 30, access: 'read' } },
    withCookie(member.sessionCookie)
  )
  expect(response.status).toBe(201)
  memberToken = (await responseJSON(response, cloudAccessTokenCreatedResponseSchema)).token
})

afterAll(async () => {
  await fixture.close()
})

describe('MCP tools and teams', () => {
  test('list only the files a secret team lets its members reach', async () => {
    expect(await listedOverMCP(memberToken)).toEqual(['Sketch'])
    await api(owner).teams.putTeamMember({
      params: { teamId, userId: member.userId },
      body: { role: 'viewer' }
    })
    expect(await listedOverMCP(memberToken)).toEqual(['Roadmap', 'Sketch'])
  })
})
