import { describe, expect, test } from 'bun:test'

import {
  DEFAULT_AGENT_MODE,
  deviceAgentMode,
  projectAgentMode,
  setDeviceAgentMode,
  setProjectAgentMode
} from '@/app/forevector/versions/agents/mode'

describe('the device’s agent mode (Settings > AI > How it edits)', () => {
  test('a project without a mode of its own takes the device’s', () => {
    const space = 'space-device-mode'
    expect(deviceAgentMode()).toBe(DEFAULT_AGENT_MODE)
    setDeviceAgentMode('suggest')
    expect(deviceAgentMode()).toBe('suggest')
    expect(projectAgentMode(space)).toBe('suggest')
  })

  test('a project’s own mode wins over the device’s', () => {
    const space = 'space-own-mode'
    setDeviceAgentMode('copy')
    setProjectAgentMode(space, 'live')
    expect(projectAgentMode(space)).toBe('live')
  })
})
