import { describe, expect, test } from 'bun:test'

import {
  claudeCodeRemoveCommand,
  CODEX_APPROVE_FLAG,
  launcherPort,
  shellWord,
  terminalAgentSetup
} from '@/app/forevector/automation/terminal-agents'

const APP = '/Applications/Onnich.app/Contents/MacOS/Onnich'

describe('terminal agent setup', () => {
  test('adds the app’s own launcher, for every project in Claude Code, with no token', () => {
    const setup = terminalAgentSetup(APP, null)

    expect(setup.claudeCode).toBe(`claude mcp add --scope user onnich -- ${APP} mcp`)
    expect(setup.codex).toBe(`codex mcp add onnich -- ${APP} mcp`)
    expect(setup.codexApprove).toBe(`-c 'mcp_servers.onnich.default_tools_approval_mode="approve"'`)
    expect(JSON.parse(setup.json)).toEqual({
      mcpServers: { onnich: { command: APP, args: ['mcp'] } }
    })
    expect(Object.values(setup).join('\n')).not.toMatch(/token|bearer/i)
  })

  test('removes an entry under an older name from every project in Claude Code', () => {
    expect(claudeCodeRemoveCommand('tomadora')).toBe('claude mcp remove --scope user tomadora')
  })

  test('names the port only when Settings moved the server off the default', () => {
    expect(launcherPort('http://127.0.0.1:7600')).toBeNull()
    expect(launcherPort('http://127.0.0.1:7640')).toBe(7640)

    const setup = terminalAgentSetup(APP, 7640)
    expect(setup.claudeCode).toEndWith(`${APP} mcp --port 7640`)
    expect(JSON.parse(setup.json).mcpServers.onnich.args).toEqual(['mcp', '--port', '7640'])
    expect(setup.json).toContain('"args": ["mcp", "--port", "7640"]')
  })

  test('quotes a path a shell would split, and leaves a plain one as it is', () => {
    expect(shellWord(APP)).toBe(APP)
    expect(shellWord('C:\\Program Files\\Onnich\\Onnich.exe')).toBe(
      `'C:\\Program Files\\Onnich\\Onnich.exe'`
    )
    expect(shellWord("/Users/o'neil/Onnich")).toBe(`'/Users/o'\\''neil/Onnich'`)

    const setup = terminalAgentSetup('/Users/me/My Apps/Onnich.app/Contents/MacOS/Onnich', null)
    expect(setup.codex).toBe(
      `codex mcp add onnich -- '/Users/me/My Apps/Onnich.app/Contents/MacOS/Onnich' mcp`
    )
    // A client given JSON starts the program itself, so the path stays unquoted there.
    expect(JSON.parse(setup.json).mcpServers.onnich.command).toBe(
      '/Users/me/My Apps/Onnich.app/Contents/MacOS/Onnich'
    )
  })

  test('approves the server’s tools for one Codex run by the name it is added under', () => {
    expect(CODEX_APPROVE_FLAG).toContain('mcp_servers.onnich.')
  })
})
