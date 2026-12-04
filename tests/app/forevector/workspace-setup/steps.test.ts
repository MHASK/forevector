import { describe, expect, test } from 'bun:test'

import { stepAfter, workspaceSetupSteps } from '@/app/forevector/workspace-setup/steps'

describe('workspaceSetupSteps', () => {
  test('names a workspace, invites people, then makes its first project', () => {
    expect(workspaceSetupSteps('workspace')).toEqual(['name', 'invite', 'project'])
  })

  test('names a team, then makes its first project', () => {
    expect(workspaceSetupSteps('team')).toEqual(['name', 'project'])
  })

  test('goes to the next step, and past the last to none', () => {
    expect(stepAfter(['name', 'invite', 'project'], 'name')).toBe('invite')
    expect(stepAfter(['name', 'project'], 'name')).toBe('project')
    expect(stepAfter(['name', 'project'], 'project')).toBeNull()
  })
})
