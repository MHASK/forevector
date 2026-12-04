import { afterEach, describe, expect, test } from 'bun:test'

import {
  connectPlan,
  parseConnectPreview,
  previewConnect,
  writeConnect
} from '@/app/forevector/automation/agent-connect'

import { clearTauriMocks, mockTauriIPC } from '#tests/helpers/tauri/mocks'

/**
 * What the desktop app answers for a Codex file with another server's token in it
 * (`desktop/src/agents/connect`, `dump_previews`): the change only, the token masked.
 */
const CODEX_PREVIEW = {
  path: '/Users/ana/.codex/config.toml',
  exists: true,
  digest: '00a6d4ed1eaaf99ec4eea5b89c331cb140cfcd398fa0440d5629798a89c9b90c',
  outcome: {
    kind: 'change',
    asked: {
      diff: [
        { kind: 'gap', count: 14 },
        { kind: 'same', text: 'http_headers = { Authorization = "••••••" }' },
        { kind: 'add', text: '' },
        { kind: 'add', text: '[mcp_servers.tomadora]' }
      ],
      unchanged: false
    },
    approved: {
      diff: [{ kind: 'add', text: 'default_tools_approval_mode = "approve"' }],
      unchanged: false
    },
    approvesAlready: false,
    hidden: true
  }
}

afterEach(clearTauriMocks)

describe('one-click connect preview', () => {
  test('picks the asked or the approved change without reading the file again', () => {
    const preview = parseConnectPreview(CODEX_PREVIEW, 'codex', 7640)
    const asked = connectPlan(preview, false)
    expect(asked).toMatchObject({
      kind: 'change',
      target: 'codex',
      exists: true,
      hidden: true,
      approve: false,
      port: 7640,
      digest: CODEX_PREVIEW.digest
    })
    if (asked.kind !== 'change') return
    expect(asked.diff).toEqual(CODEX_PREVIEW.outcome.asked.diff)
    const approved = connectPlan(preview, true)
    expect(approved).toMatchObject({ approve: true, diff: CODEX_PREVIEW.outcome.approved.diff })
  })

  test('Claude Desktop has no approval to switch', () => {
    const preview = parseConnectPreview(
      { ...CODEX_PREVIEW, outcome: { ...CODEX_PREVIEW.outcome, approved: null } },
      'claude-desktop',
      null
    )
    expect(connectPlan(preview, true)).toMatchObject({
      approve: false,
      diff: CODEX_PREVIEW.outcome.asked.diff
    })
  })

  test('shows a refusal with only its reason', () => {
    const preview = parseConnectPreview(
      { ...CODEX_PREVIEW, outcome: { kind: 'refused', reason: 'unsafe-form' } },
      'codex',
      null
    )
    expect(connectPlan(preview, false)).toEqual({
      kind: 'refused',
      target: 'codex',
      path: CODEX_PREVIEW.path,
      reason: 'unsafe-form'
    })
  })

  test('refuses an answer that carries file text instead of a change', () => {
    expect(() => parseConnectPreview({ path: '/x', text: 'TOKEN = "x"' }, 'codex', null)).toThrow()
    expect(() =>
      parseConnectPreview(
        {
          ...CODEX_PREVIEW,
          outcome: { ...CODEX_PREVIEW.outcome, asked: { diff: [{ kind: 'same' }] } }
        },
        'codex',
        null
      )
    ).toThrow()
  })

  test('sends back the change the person saw, never file text', async () => {
    const calls: { cmd: string; args: unknown }[] = []
    await mockTauriIPC((cmd, args) => {
      calls.push({ cmd, args })
      if (cmd === 'agent_config_preview') return CODEX_PREVIEW
      if (cmd === 'agent_config_write') return { path: CODEX_PREVIEW.path, backup: null }
      return null
    })
    const preview = await previewConnect('codex', 7640)
    const plan = connectPlan(preview, true)
    if (plan.kind !== 'change') throw new Error('expected a change')
    expect(await writeConnect(plan)).toEqual({ path: CODEX_PREVIEW.path, backup: null })
    expect(calls).toEqual([
      { cmd: 'agent_config_preview', args: { target: 'codex', port: 7640 } },
      {
        cmd: 'agent_config_write',
        args: { target: 'codex', port: 7640, approve: true, digest: CODEX_PREVIEW.digest }
      }
    ])
  })
})
