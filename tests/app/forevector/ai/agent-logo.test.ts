import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseAgentLogo } from '@open-pencil/core/canvas'
import { ACP_AGENTS, AI_PROVIDERS } from '@open-pencil/core/constants'

import {
  AI_LOGOS,
  agentLogo,
  agentLogoNamed,
  isAILogo,
  providerMark
} from '@/app/forevector/ai/agent-logo'

const ICONS = join(
  dirname(fileURLToPath(import.meta.resolve('@lobehub/icons-static-svg/package.json'))),
  'icons'
)

describe('AI logos', () => {
  test.each([...AI_LOGOS])('%s is a LobeHub logo the canvas can draw', (logo) => {
    const svg = readFileSync(join(ICONS, `${logo}.svg`), 'utf8')
    expect(svg).toContain('fill="currentColor"')
    const art = parseAgentLogo(svg)
    expect(art?.grid).toBe(24)
    expect(art?.paths.length).toBeGreaterThan(0)
  })

  test('only the listed logos count as logos', () => {
    expect(isAILogo('claudecode')).toBe(true)
    expect(isAILogo('bot')).toBe(false)
    expect(isAILogo(null)).toBe(false)
    expect(isAILogo(undefined)).toBe(false)
  })
})

describe('provider marks', () => {
  test('providers and agents show their logos in Settings', () => {
    expect(providerMark('anthropic')).toBe('anthropic')
    expect(providerMark('chatgpt')).toBe('openai')
    expect(providerMark('google')).toBe('gemini')
    expect(providerMark('ollama')).toBe('ollama')
    expect(providerMark('acp:claude-code')).toBe('claudecode')
    expect(providerMark('acp:gemini-cli')).toBe('geminicli')
    expect(providerMark('acp:grok-build')).toBe('grok')
  })

  test('the harness shows the agent mark, and a server not known here the server mark', () => {
    expect(providerMark('harness:pi')).toBe('agent')
    expect(providerMark('custom')).toBe('server')
    expect(providerMark('toString')).toBe('server')
  })

  test('every ACP agent has a logo', () => {
    for (const agent of ACP_AGENTS) expect(isAILogo(providerMark(`acp:${agent.id}`))).toBe(true)
  })
})

describe('agent logos', () => {
  test.each([
    ['Claude Code', 'claudecode'],
    ['Codex', 'codex'],
    ['Codex 2', 'codex'],
    ['Cursor', 'cursor'],
    ['Gemini CLI', 'geminicli'],
    ['Antigravity CLI', 'antigravity'],
    ['Antigravity', 'antigravity'],
    ['Grok Build', 'grok'],
    ['Grok', 'grok']
  ] as const)('an outside agent called %s shows %s', (name, logo) => {
    expect(agentLogo({ kind: 'mcp', agent: name })).toBe(logo)
  })

  test.each([
    ['claude-code', 'claudecode'],
    ['codex-mcp-client', 'codex'],
    ['cursor-vscode', 'cursor'],
    ['gemini-cli-mcp-client', 'geminicli'],
    ['antigravity', 'antigravity']
  ] as const)('an agent whose MCP client is %s shows %s', (client, logo) => {
    expect(agentLogo({ kind: 'mcp', model: client })).toBe(logo)
    expect(agentLogo({ kind: 'acp', model: client })).toBe(logo)
  })

  test('an agent shows the same logo its provider row does in Settings', () => {
    for (const agent of ACP_AGENTS) {
      const mark: string = providerMark(`acp:${agent.id}`)
      expect<string | null>(agentLogo({ kind: 'mcp', agent: agent.name })).toBe(mark)
      expect<string | null>(agentLogo({ kind: 'acp', model: agent.id })).toBe(mark)
    }
  })

  test.each([
    ['claude-sonnet-5-5', 'anthropic'],
    ['anthropic/claude-opus-5.5', 'anthropic'],
    ['gpt-6.2-sol', 'openai'],
    ['openai/gpt-6.2-sol', 'openai'],
    ['o4-mini', 'openai'],
    ['gemini-4-argon', 'gemini'],
    ['google/gemini-3.8-flash', 'gemini'],
    ['x-ai/grok-5', 'grok'],
    ['deepseek-flash', 'deepseek'],
    ['glm-5.3', 'zai'],
    ['minimax/minimax-m3.1-flash:free', 'minimax']
  ] as const)('the in-app agent on %s shows %s', (model, logo) => {
    expect(agentLogo({ kind: 'chat', model })).toBe(logo)
  })

  test('the in-app agent on each recommended model of a provider shows that provider', () => {
    for (const provider of AI_PROVIDERS) {
      const mark = providerMark(provider.id)
      if (!isAILogo(mark) || provider.id === 'openrouter') continue
      for (const model of provider.models) {
        expect(`${model.id} ${agentLogo({ kind: 'chat', model: model.id })}`).toBe(
          `${model.id} ${mark}`
        )
      }
    }
  })

  test('an agent not known here shows the agent mark', () => {
    expect(agentLogo({ kind: 'mcp', model: 'vscode' })).toBeNull()
    expect(agentLogo({ kind: 'mcp', agent: 'Fern', model: 'my-tool' })).toBeNull()
    expect(agentLogo({ kind: 'chat', model: 'moonshotai/kimi-k3' })).toBeNull()
    expect(agentLogo({ kind: 'chat', model: 'llama3.2' })).toBeNull()
    expect(agentLogo({ kind: 'harness', model: 'claude-sonnet-5-5' })).toBeNull()
    expect(agentLogo({ kind: 'chat' })).toBeNull()
    expect(agentLogo({})).toBeNull()
  })

  test('a callsign is no program', () => {
    expect(agentLogo({ kind: 'chat', agent: 'Fern', model: 'claude-sonnet-5-5' })).toBe('anthropic')
  })

  test('an agent known by the name it goes by in a room', () => {
    expect(agentLogoNamed('Claude Code · Mo')).toBe('claudecode')
    expect(agentLogoNamed('Codex')).toBe('codex')
    expect(agentLogoNamed('Fern · Mo')).toBeNull()
    expect(agentLogoNamed('')).toBeNull()
  })
})
