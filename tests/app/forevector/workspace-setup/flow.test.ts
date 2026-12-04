import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'

import { fetchStub } from '@open-pencil/test-support/fetch'

import { addCloudServer, cloudServers, removeCloudServer } from '@/app/cloud/servers/store'
import { refreshCloudConnection } from '@/app/cloud/sessions/connection'
import type { HomeScope } from '@/app/cloud/teams/browser'
import {
  acceptPendingWorkspaceInvitation,
  loadPendingWorkspaceInvitations,
  pendingWorkspaceInvitations
} from '@/app/forevector/workspace-setup/join'
import {
  closeWorkspaceSetup,
  openWorkspaceSetup,
  workspaceSetup
} from '@/app/forevector/workspace-setup/state'
import { useWorkspaceSetup } from '@/app/forevector/workspace-setup/use'

import { cloudDiscoveryFixture } from '#tests/helpers/cloud/discovery'

const ORIGIN = 'https://cloud.example.com'
const PERSONAL = '00000000-0000-4000-8000-000000000001'
const ACME = '00000000-0000-4000-8000-000000000002'
const TEAM = '00000000-0000-4000-8000-000000000003'
const PROJECT = '00000000-0000-4000-8000-000000000004'
const INVITATION = '00000000-0000-4000-8000-000000000005'
const OTHER_TEAM = '00000000-0000-4000-8000-000000000006'
const NOW = '2026-12-04T00:00:00.000Z'

type Answer = { status: number; body?: unknown }
type Handler = (body: unknown) => Answer
let answers: Partial<Record<string, Handler>> = {}
let requests: { route: string; body: unknown }[] = []

function workspace(id: string, name: string) {
  return { id, name, slug: name.toLowerCase(), role: 'admin', createdAt: NOW, updatedAt: NOW }
}

function team(id: string, name: string, joined: boolean) {
  return {
    id,
    workspaceId: ACME,
    name,
    description: null,
    visibility: 'open',
    role: joined ? 'admin' : null,
    canManage: joined,
    canCreateProjects: joined,
    canJoin: !joined,
    joinRequested: false,
    memberCount: 1,
    createdAt: NOW,
    updatedAt: NOW
  }
}

function browser() {
  return { teams: [], projects: [], canCreateTeams: true, canManageWorkspace: true }
}

function invitation(email: string) {
  return {
    invitation: {
      id: crypto.randomUUID(),
      email,
      role: 'editor',
      invitedBy: { id: 'user-mo', name: 'Mo' },
      invitedAt: NOW,
      expiresAt: '2026-12-11T00:00:00.000Z'
    },
    acceptanceURL: `${ORIGIN}/invitations/${email}#secret`
  }
}

beforeEach(() => {
  requests = []
  const workspaces = [workspace(PERSONAL, 'Mo’s workspace')]
  answers = {
    'GET /api/account/status': () => ({
      status: 200,
      body: {
        user: { userId: 'user-mo', email: 'ada@acme.com', name: 'Ada' },
        state: 'active'
      }
    }),
    'GET /api/workspaces': () => ({ status: 200, body: { workspaces } }),
    [`GET /api/workspaces/${PERSONAL}/teams`]: () => ({ status: 200, body: browser() }),
    [`GET /api/workspaces/${ACME}/teams`]: () => ({ status: 200, body: browser() }),
    'POST /api/workspaces': (body) => {
      const created = workspace(ACME, (body as { name: string }).name)
      workspaces.push(created)
      return { status: 201, body: { workspace: created } }
    }
  }
  spyOn(globalThis, 'fetch').mockImplementation(
    fetchStub(async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init)
      const url = new URL(request.url)
      if (url.pathname === '/.well-known/tomadora') {
        return Response.json(cloudDiscoveryFixture(ORIGIN))
      }
      const route = `${request.method} ${url.pathname}`
      const text = await request.text()
      const body: unknown = text ? JSON.parse(text) : null
      requests.push({ route, body })
      const handler = answers[route]
      if (!handler) return Response.json({ error: { code: 'not_found' } }, { status: 404 })
      const answer = handler(body)
      return answer.status === 204
        ? new Response(null, { status: 204 })
        : Response.json(answer.body ?? {}, { status: answer.status })
    })
  )
})

afterEach(() => {
  closeWorkspaceSetup()
  for (const server of cloudServers.value) removeCloudServer(server.id)
})

async function signedIn(): Promise<string> {
  const server = await addCloudServer({ kind: 'self-hosted', url: ORIGIN })
  await refreshCloudConnection(server)
  return server.id
}

function routes(): string[] {
  return requests.map((request) => request.route).filter((route) => !route.startsWith('GET'))
}

describe('Setting up a workspace', () => {
  test('names it after a work address, invites people, makes its first project, and lands there', async () => {
    const serverId = await signedIn()
    answers[`POST /api/workspaces/${ACME}/invitations`] = (body) => {
      const email = (body as { email: string }).email
      return email === 'taken@acme.com'
        ? { status: 409, body: { error: { code: 'already_member' } } }
        : { status: 201, body: invitation(email) }
    }
    answers[`POST /api/workspaces/${ACME}/teams`] = (body) => ({
      status: 201,
      body: { team: { ...team(TEAM, (body as { name: string }).name, true) } }
    })
    answers[`POST /api/teams/${TEAM}/projects`] = (body) => ({
      status: 201,
      body: {
        project: {
          id: PROJECT,
          workspaceId: ACME,
          teamId: TEAM,
          name: (body as { name: string }).name,
          description: null,
          role: 'admin',
          canManage: true,
          createdAt: NOW,
          updatedAt: NOW
        }
      }
    })
    const landed: { workspaceId: string; scope: HomeScope }[] = []
    openWorkspaceSetup({ kind: 'workspace', serverId })
    const setup = useWorkspaceSetup(
      { kind: 'workspace', serverId },
      { land: (workspaceId, scope) => landed.push({ workspaceId, scope }) }
    )

    expect(setup.name.value).toBe('Acme')
    setup.name.value = 'ACME'
    await setup.submitName()
    expect(setup.step.value).toBe('invite')
    expect(setup.workspaceId.value).toBe(ACME)
    expect(requests.find((request) => request.route === 'POST /api/workspaces')?.body).toEqual({
      name: 'ACME'
    })

    expect(setup.paste(0, 'grace@acme.com, someone@gmail.com\ntaken@acme.com')).toBe(
      true
    )
    expect(setup.rows.value).toHaveLength(3)
    setup.addRow()
    setup.setRow(3, { email: 'ada@acme.com' })
    await setup.sendInvites()
    expect(setup.rows.value.at(3)?.problem).toBe('self')
    expect(routes().filter((route) => route.endsWith('/invitations'))).toEqual([])

    setup.removeRow(3)
    await setup.sendInvites()
    const sent = setup.rows.value.filter((row) => row.sent)
    expect(sent.map((row) => [row.email, row.role])).toEqual([
      ['grace@acme.com', 'editor'],
      ['someone@gmail.com', 'editor']
    ])
    expect(sent.every((row) => row.link?.startsWith(`${ORIGIN}/invitations/`))).toBe(true)
    expect(setup.rows.value.find((row) => row.email === 'taken@acme.com')?.problem).toBe(
      'already-member'
    )

    await setup.skip()
    expect(setup.step.value).toBe('project')
    setup.project.value = 'Acme Platform redesign'
    await setup.submitProject()

    expect(requests.find((request) => request.route.endsWith('/teams'))?.body).toEqual({
      name: 'ACME',
      visibility: 'open'
    })
    expect(landed).toEqual([{ workspaceId: ACME, scope: { kind: 'project', id: PROJECT } }])
    expect(workspaceSetup.value).toBeNull()
  })

  test('renames the workspace when its name changes after going back to the first step', async () => {
    const serverId = await signedIn()
    answers[`PATCH /api/workspaces/${ACME}`] = (body) => ({
      status: 200,
      body: { workspace: workspace(ACME, (body as { name: string }).name) }
    })
    const setup = useWorkspaceSetup({ kind: 'workspace', serverId }, { land: () => undefined })
    await setup.submitName()
    setup.open('name')
    setup.name.value = 'ACME Inc'
    await setup.submitName()
    expect(routes()).toEqual(['POST /api/workspaces', `PATCH /api/workspaces/${ACME}`])
  })

  test('says why the server refused, and stays on the step', async () => {
    const serverId = await signedIn()
    answers['POST /api/workspaces'] = () => ({
      status: 403,
      body: { error: { code: 'forbidden' } }
    })
    const setup = useWorkspaceSetup({ kind: 'workspace', serverId }, { land: () => undefined })
    await setup.submitName()
    expect(setup.failure.value).toBe('forbidden')
    expect(setup.step.value).toBe('name')
  })

  test('skipping the project lands on the whole workspace', async () => {
    const serverId = await signedIn()
    const landed: HomeScope[] = []
    const setup = useWorkspaceSetup(
      { kind: 'workspace', serverId },
      { land: (_, scope) => landed.push(scope) }
    )
    await setup.submitName()
    await setup.skip()
    await setup.skip()
    expect(landed).toEqual([{ kind: 'all' }])
  })
})

describe('Setting up a team', () => {
  test('makes an open team, then its first project', async () => {
    const serverId = await signedIn()
    answers[`POST /api/workspaces/${PERSONAL}/teams`] = (body) => ({
      status: 201,
      body: {
        team: { ...team(TEAM, (body as { name: string }).name, true), workspaceId: PERSONAL }
      }
    })
    const landed: HomeScope[] = []
    const setup = useWorkspaceSetup(
      { kind: 'team', serverId, workspaceId: PERSONAL },
      { land: (_, scope) => landed.push(scope) }
    )
    expect(setup.steps).toEqual(['name', 'project'])
    expect(setup.name.value).toBe('')
    setup.name.value = 'Design'
    await setup.submitName()
    expect(setup.teamId.value).toBe(TEAM)
    expect(setup.step.value).toBe('project')
    await setup.skip()
    expect(landed).toEqual([{ kind: 'team', id: TEAM }])
  })
})

describe('Invitations waiting for the account', () => {
  test('lists none from a server without them', async () => {
    const serverId = await signedIn()
    expect(await loadPendingWorkspaceInvitations(serverId)).toEqual([])
  })

  test('joins one, then the workspace’s open teams, and forgets it', async () => {
    const serverId = await signedIn()
    answers['GET /api/workspace-invitations'] = () => ({
      status: 200,
      body: {
        invitations: [
          {
            id: INVITATION,
            workspaceId: ACME,
            workspaceName: 'ACME',
            role: 'editor',
            inviterName: 'Mo',
            recipientHint: 'ne***@example.com',
            expiresAt: '2026-12-11T00:00:00.000Z'
          }
        ]
      }
    })
    answers[`POST /api/workspace-invitations/${INVITATION}/accept`] = () => ({
      status: 200,
      body: { workspaceId: ACME, role: 'editor' }
    })
    answers[`GET /api/workspaces/${ACME}/teams`] = () => ({
      status: 200,
      body: {
        teams: [team(TEAM, 'ACME', false), team(OTHER_TEAM, 'Joined', true)],
        projects: [],
        canCreateTeams: true,
        canManageWorkspace: false
      }
    })
    answers[`POST /api/teams/${TEAM}/join`] = () => ({
      status: 200,
      body: { team: team(TEAM, 'ACME', true) }
    })

    const listed = await loadPendingWorkspaceInvitations(serverId)
    expect(listed.map((entry) => entry.workspaceName)).toEqual(['ACME'])
    expect(await acceptPendingWorkspaceInvitation(serverId, INVITATION)).toEqual({
      workspaceId: ACME
    })
    expect(routes()).toEqual([
      `POST /api/workspace-invitations/${INVITATION}/accept`,
      `POST /api/teams/${TEAM}/join`
    ])
    expect(pendingWorkspaceInvitations(serverId)).toEqual([])
  })

  test('says an invitation that is gone is gone', async () => {
    const serverId = await signedIn()
    expect(await acceptPendingWorkspaceInvitation(serverId, INVITATION)).toEqual({
      failure: 'gone'
    })
  })
})
