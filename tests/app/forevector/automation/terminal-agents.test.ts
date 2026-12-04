import { describe, expect, test } from 'bun:test'

import {
  CODEX_APPROVE_FLAG,
  launcherPort,
  shellWord,
  terminalAgentSetup
} from '@/app/forevector/automation/terminal-agents'

const APP = '/Applications/Tomadora.app/Contents/MacOS/Tomadora'

describe('terminal agent setup', () => {
  test('adds the app’s own launcher, for every project in Claude Code, with no token', () => {
    const setup = terminalAgentSetup(APP, null)

    expect(setup.claudeCode).toBe(`claude mcp add --scope user tomadora -- ${APP} mcp`)
    expect(setup.codex).toBe(`codex mcp add tomadora -- ${APP} mcp`)
    expect(setup.codexApprove).toBe(
      `-c 'mcp_servers.tomadora.default_tools_approval_mode="approve"'`
    )
    expect(JSON.parse(setup.json)).toEqual({
      mcpServers: { tomadora: { command: APP, args: ['mcp'] } }
    })
    expect(Object.values(setup).join('\n')).not.toMatch(/token|bearer/i)
  })

  test('names the port only when Settings moved the server off the default', () => {
    expect(launcherPort('http://127.0.0.1:7600')).toBeNull()
    expect(launcherPort('http://127.0.0.1:7640')).toBe(7640)

    const setup = terminalAgentSetup(APP, 7640)
    expect(setup.claudeCode).toEndWith(`${APP} mcp --port 7640`)
    expect(JSON.parse(setup.json).mcpServers.tomadora.args).toEqual(['mcp', '--port', '7640'])
    expect(setup.json).toContain('"args": ["mcp", "--port", "7640"]')
  })

  test('quotes a path a shell would split, and leaves a plain one as it is', () => {
    expect(shellWord(APP)).toBe(APP)
    expect(shellWord('C:\\Program Files\\Tomadora\\Tomadora.exe')).toBe(
      `'C:\\Program Files\\Tomadora\\Tomadora.exe'`
    )
    expect(shellWord("/Users/o'neil/Tomadora")).toBe(`'/Users/o'\\''neil/Tomadora'`)

    const setup = terminalAgentSetup('/Users/me/My Apps/Tomadora.app/Contents/MacOS/Tomadora', null)
    expect(setup.codex).toBe(
      `codex mcp add tomadora -- '/Users/me/My Apps/Tomadora.app/Contents/MacOS/Tomadora' mcp`
    )
    // A client given JSON starts the program itself, so the path stays unquoted there.
    expect(JSON.parse(setup.json).mcpServers.tomadora.command).toBe(
      '/Users/me/My Apps/Tomadora.app/Contents/MacOS/Tomadora'
    )
  })

  test('approves the server’s tools for one Codex run by the name it is added under', () => {
    expect(CODEX_APPROVE_FLAG).toContain('mcp_servers.tomadora.')
  })
})
