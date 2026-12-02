import { describe, expect, test } from 'bun:test'

import type { AccessRequest } from '#cloud/server/auth/access-control'
import {
  documentGrantsFrom,
  grantsAllow,
  strongestRole,
  type DocumentAccessFacts
} from '#cloud/server/teams/access'
import { emailDomain, isDomainJoinProvider } from '#cloud/server/teams/sign-in'

const READ: AccessRequest = { document: ['read'] }
const EDIT: AccessRequest = { document: ['edit'] }
const SHARE: AccessRequest = { document: ['share'] }
const PURGE: AccessRequest = { document: ['purge'] }

function facts(overrides: Partial<DocumentAccessFacts>): DocumentAccessFacts {
  return {
    workspaceRole: 'editor',
    workspaceOwner: false,
    maker: false,
    placement: null,
    grant: null,
    groupGrant: null,
    ...overrides
  }
}

function can(input: Partial<DocumentAccessFacts>, request: AccessRequest): boolean {
  return grantsAllow(documentGrantsFrom(facts(input)), request)
}

const open = { visibility: 'open', teamRole: null, projectRole: null } as const
const closed = { visibility: 'closed', teamRole: null, projectRole: null } as const
const secret = { visibility: 'secret', teamRole: null, projectRole: null } as const

describe('team access resolution', () => {
  test('a draft follows the workspace role, as every file did before teams', () => {
    expect(can({ workspaceRole: 'editor' }, EDIT)).toBe(true)
    expect(can({ workspaceRole: 'viewer' }, READ)).toBe(true)
    expect(can({ workspaceRole: 'viewer' }, EDIT)).toBe(false)
    expect(can({ workspaceRole: null }, READ)).toBe(false)
  })

  test('an open team lets every member view, a closed or secret one only its members', () => {
    expect(can({ placement: open }, READ)).toBe(true)
    expect(can({ placement: open }, EDIT)).toBe(false)
    expect(can({ placement: closed }, READ)).toBe(false)
    expect(can({ placement: secret }, READ)).toBe(false)
    expect(can({ placement: { ...closed, teamRole: 'viewer' } }, READ)).toBe(true)
    expect(can({ placement: { ...secret, teamRole: 'editor' } }, EDIT)).toBe(true)
  })

  test('team and project roles combine, the most permissive winning', () => {
    const viewerInTeam = { ...closed, teamRole: 'viewer' } as const
    expect(can({ placement: viewerInTeam }, EDIT)).toBe(false)
    expect(can({ placement: { ...viewerInTeam, projectRole: 'editor' } }, EDIT)).toBe(true)
    // A project override never takes away what the team gives.
    expect(can({ placement: { ...closed, teamRole: 'editor', projectRole: 'viewer' } }, EDIT)).toBe(
      true
    )
    expect(can({ placement: { ...closed, teamRole: 'editor' } }, PURGE)).toBe(false)
    expect(can({ placement: { ...closed, teamRole: 'admin' } }, PURGE)).toBe(true)
  })

  test('workspace administrators and the owner keep full control, secret teams included', () => {
    expect(can({ workspaceRole: 'admin', placement: secret }, PURGE)).toBe(true)
    expect(can({ workspaceRole: 'editor', workspaceOwner: true, placement: secret }, PURGE)).toBe(
      true
    )
  })

  test('a workspace viewer never edits, whatever a team, project, or file grant says', () => {
    const viewer = { workspaceRole: 'viewer' } as const
    expect(can({ ...viewer, placement: { ...closed, teamRole: 'admin' } }, EDIT)).toBe(false)
    expect(can({ ...viewer, placement: { ...closed, projectRole: 'editor' } }, READ)).toBe(true)
    expect(can({ ...viewer, grant: 'edit' }, EDIT)).toBe(false)
    expect(can({ ...viewer, grant: 'edit' }, SHARE)).toBe(false)
    expect(can({ ...viewer, maker: true }, EDIT)).toBe(false)
  })

  test('a secret team’s file is out of reach of everyone without a role in its tree', () => {
    expect(can({ placement: secret, maker: true }, READ)).toBe(false)
    expect(can({ placement: secret, groupGrant: 'view' }, READ)).toBe(true)
    expect(can({ placement: { ...secret, projectRole: 'viewer' } }, READ)).toBe(true)
    // A grant to them alone is explicit, and reaches them even from outside the workspace.
    expect(can({ placement: secret, grant: 'edit' }, EDIT)).toBe(true)
    expect(can({ workspaceRole: null, placement: secret, grant: 'view' }, READ)).toBe(true)
  })

  test('group grants count only for members of the workspace', () => {
    expect(can({ workspaceRole: null, groupGrant: 'edit' }, READ)).toBe(false)
    expect(can({ placement: closed, groupGrant: 'edit' }, EDIT)).toBe(true)
  })

  test('the maker of a file in a team they reach keeps owner rights there', () => {
    const grants = documentGrantsFrom(facts({ placement: open, maker: true }))
    expect(grants.map((grant) => grant.source)).toEqual(['owner', 'workspace'])
    expect(grantsAllow(grants, PURGE)).toBe(true)
  })

  test('helpers', () => {
    expect(strongestRole(['viewer', null, 'admin', 'editor'])).toBe('admin')
    expect(strongestRole([])).toBeNull()
    expect(emailDomain('Ada@Example.COM')).toBe('example.com')
    expect(emailDomain('no-domain')).toBeNull()
    expect(isDomainJoinProvider('google')).toBe(true)
    expect(isDomainJoinProvider('github')).toBe(false)
  })
})
