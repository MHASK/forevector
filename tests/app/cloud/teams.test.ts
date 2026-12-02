import { describe, expect, test } from 'bun:test'

import { CloudAPIError } from '@open-pencil/cloud/client'
import type { ProjectSummary, TeamSummary, WorkspaceBrowser } from '@open-pencil/cloud/contract'

import { homeScope, inHomeScope, scopeTarget, selectHomeScope } from '@/app/cloud/teams/browser'
import { teamFailureOf } from '@/app/cloud/teams/client'

const WORKSPACE = '00000000-0000-4000-8000-000000000001'
const DESIGN = '00000000-0000-4000-8000-000000000002'
const SITE = '00000000-0000-4000-8000-000000000003'
const LAUNCH = '00000000-0000-4000-8000-000000000004'

function team(id: string, name: string): TeamSummary {
  return {
    id,
    workspaceId: WORKSPACE,
    name,
    description: null,
    visibility: 'open',
    role: 'editor',
    canManage: false,
    canCreateProjects: true,
    canJoin: false,
    joinRequested: false,
    memberCount: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z'
  }
}

function project(id: string, teamId: string, name: string): ProjectSummary {
  return {
    id,
    workspaceId: WORKSPACE,
    teamId,
    name,
    description: null,
    role: 'editor',
    canManage: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z'
  }
}

const browser: WorkspaceBrowser = {
  teams: [team(DESIGN, 'Design')],
  projects: [project(SITE, DESIGN, 'Site')],
  canCreateTeams: true,
  canManageWorkspace: false
}

describe('Home’s places in a workspace', () => {
  test('list every file, the drafts, a team’s projects, or one project', () => {
    expect(inHomeScope(SITE, { kind: 'all' }, browser)).toBe(true)
    expect(inHomeScope(null, { kind: 'all' }, browser)).toBe(true)
    expect(inHomeScope(null, { kind: 'drafts' }, browser)).toBe(true)
    expect(inHomeScope(SITE, { kind: 'drafts' }, browser)).toBe(false)
    expect(inHomeScope(SITE, { kind: 'team', id: DESIGN }, browser)).toBe(true)
    expect(inHomeScope(null, { kind: 'team', id: DESIGN }, browser)).toBe(false)
    expect(inHomeScope(SITE, { kind: 'project', id: SITE }, browser)).toBe(true)
    expect(inHomeScope(LAUNCH, { kind: 'project', id: SITE }, browser)).toBe(false)
  })

  test('name the team and project a place points at', () => {
    expect(scopeTarget({ kind: 'project', id: SITE }, browser)).toEqual({
      team: browser.teams[0] ?? null,
      project: browser.projects[0] ?? null
    })
    expect(scopeTarget({ kind: 'drafts' }, browser)).toEqual({ team: null, project: null })
  })

  test('fall back to every file once the team or project is gone', () => {
    selectHomeScope(WORKSPACE, { kind: 'project', id: SITE })
    expect(homeScope(WORKSPACE, browser)).toEqual({ kind: 'project', id: SITE })
    expect(homeScope(WORKSPACE, { ...browser, projects: [] })).toEqual({ kind: 'all' })
    selectHomeScope(WORKSPACE, { kind: 'team', id: LAUNCH })
    expect(homeScope(WORKSPACE, browser)).toEqual({ kind: 'all' })
  })
})

describe('team failures', () => {
  test('say why the server refused', () => {
    expect(teamFailureOf(new CloudAPIError('x', 409, 'not_empty'))).toBe('not-empty')
    expect(teamFailureOf(new CloudAPIError('x', 409, 'domain_taken'))).toBe('domain-taken')
    expect(teamFailureOf(new CloudAPIError('x', 403))).toBe('forbidden')
    expect(teamFailureOf(new CloudAPIError('x', 404))).toBe('not-found')
    expect(teamFailureOf(new CloudAPIError('x', 400))).toBe('invalid')
    expect(teamFailureOf(new Error('offline'))).toBe('unavailable')
  })
})
