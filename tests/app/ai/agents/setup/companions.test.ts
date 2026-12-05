import { describe, expect, test } from 'bun:test'

import { ACP_AGENTS } from '@onnich/core/constants'
import { expectDefined } from '@onnich/test-support/assert'

import { agentInstallCommand } from '@/app/ai/agents/setup/companions'

const codex = expectDefined(
  ACP_AGENTS.find((agent) => agent.id === 'codex'),
  'Codex'
)

describe('agentInstallCommand', () => {
  test('takes the Windows command on Windows, and the POSIX one elsewhere', () => {
    const agent = {
      ...codex,
      installCommand: 'npm i -g x',
      windowsInstallCommand: 'winget install x'
    }
    expect(agentInstallCommand(agent, false)).toBe('npm i -g x')
    expect(agentInstallCommand(agent, true)).toBe('winget install x')
    // Without a command of its own, Windows uses the shared one.
    expect(agentInstallCommand({ ...agent, windowsInstallCommand: undefined }, true)).toBe(
      'npm i -g x'
    )
  })

  test('has no command for an agent without one', () => {
    const agent = { ...codex, installCommand: undefined, windowsInstallCommand: undefined }
    expect(agentInstallCommand(agent, false)).toBeNull()
  })
})
