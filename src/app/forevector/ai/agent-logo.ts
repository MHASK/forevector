import { ACP_AGENTS, type ACPAgentDef } from '@open-pencil/core/constants'

import { OWNER_SEPARATOR } from '@/app/forevector/teammates/label'
import type { AgentPresence } from '@/app/presence/types'

/**
 * Forevector: which AI system's logo stands for a provider or an agent, from the monochrome
 * LobeHub logos the app bundles as `~icons/ai/*` (`vite/icons.ts`). Settings' provider rows
 * (`ProviderLogo.vue`) and an agent's presence (its cursor and editing tab on the canvas, its face
 * in Layers, its row among the collaborators) both ask here, so the two never disagree. An agent
 * this cannot place shows the app's agent mark.
 */

export const AI_LOGOS = [
  'anthropic',
  'antigravity',
  'claudecode',
  'codex',
  'cursor',
  'deepseek',
  'gemini',
  'geminicli',
  'grok',
  'lmstudio',
  'minimax',
  'ollama',
  'openai',
  'openrouter',
  'zai'
] as const
export type AILogo = (typeof AI_LOGOS)[number]

const LOGO_SET: ReadonlySet<string> = new Set(AI_LOGOS)

/** Whether `id` names one of the logos, as a logo passed through the canvas comes back. */
export function isAILogo(id: string | null | undefined): id is AILogo {
  return id !== null && id !== undefined && LOGO_SET.has(id)
}

/** What a provider row shows: a logo, the agent mark, or the server mark for one not known here. */
export type ProviderMark = AILogo | 'agent' | 'server'

/** Each provider's, ACP agent's and server preset's logo; `agent` for one without a logo. */
const PROVIDER_MARKS: Readonly<Record<string, ProviderMark>> = {
  anthropic: 'anthropic',
  openai: 'openai',
  chatgpt: 'openai',
  google: 'gemini',
  xai: 'grok',
  openrouter: 'openrouter',
  deepseek: 'deepseek',
  zai: 'zai',
  minimax: 'minimax',
  ollama: 'ollama',
  lmstudio: 'lmstudio',
  'acp:claude-code': 'claudecode',
  'acp:codex': 'codex',
  'acp:cursor': 'cursor',
  'acp:antigravity': 'antigravity',
  'acp:gemini-cli': 'geminicli',
  'acp:grok-build': 'grok',
  'harness:pi': 'agent'
}

/** The mark a provider, agent or server preset (such as `ollama`) shows in Settings. */
export function providerMark(provider: string): ProviderMark {
  return Object.hasOwn(PROVIDER_MARKS, provider) ? (PROVIDER_MARKS[provider] ?? 'server') : 'server'
}

function logoOf(provider: string): AILogo | null {
  const mark = providerMark(provider)
  return mark === 'agent' || mark === 'server' ? null : mark
}

/** "Antigravity CLI" also answers to "Antigravity", "Grok Build" to "Grok". */
const PROGRAM_SUFFIX = / (cli|build)$/
/** A second session of a program counts on: "Codex 2". */
const COUNT = / \d+$/

/**
 * The ACP agent a program is, by its name ("Claude Code", "Codex 2") or by the name its MCP
 * client gives ("claude-code", "codex-mcp-client"), as `outsideAgentName` matches it.
 */
function programOf(text: string | undefined): ACPAgentDef | undefined {
  const said = text?.trim().toLowerCase().replace(COUNT, '')
  if (!said) return undefined
  return ACP_AGENTS.find((agent) => {
    const name = agent.name.toLowerCase()
    return (
      said === agent.id ||
      said.startsWith(`${agent.id}-`) ||
      said === name ||
      said === name.replace(PROGRAM_SUFFIX, '')
    )
  })
}

/** Model makers by the prefix a routed model ID names them with: "anthropic/claude-…". */
const MAKERS: Readonly<Record<string, string>> = {
  anthropic: 'anthropic',
  openai: 'openai',
  google: 'google',
  'x-ai': 'xai',
  deepseek: 'deepseek',
  'z-ai': 'zai',
  minimax: 'minimax'
}

/** Model families by how their IDs start, for a provider's own IDs: "claude-…", "gpt-…". */
const FAMILIES: readonly (readonly [RegExp, string])[] = [
  [/^claude/, 'anthropic'],
  [/^(gpt|chatgpt|o\d|codex)/, 'openai'],
  [/^(gemini|gemma)/, 'google'],
  [/^grok/, 'xai'],
  [/^deepseek/, 'deepseek'],
  [/^glm/, 'zai'],
  [/^minimax/, 'minimax']
]

/** The provider whose model `model` is, by its maker's prefix or its family, if known. */
function modelProvider(model: string): string | undefined {
  const id = model.trim().toLowerCase()
  const slash = id.indexOf('/')
  if (slash !== -1) {
    const maker = MAKERS[id.slice(0, slash)]
    if (maker) return maker
  }
  const family = id.slice(slash + 1)
  return FAMILIES.find(([pattern]) => pattern.test(family))?.[1]
}

/** What presence says of an agent that tells which AI system it is. */
export type AgentIdentity = Partial<Pick<AgentPresence, 'kind' | 'model' | 'agent'>>

/**
 * The logo of the AI system `agent` is, or null to show the agent mark: the program an outside or
 * ACP agent is, by its `agent` name or its MCP client (`model`), else the maker of the model an
 * in-app agent runs on.
 */
export function agentLogo(agent: AgentIdentity): AILogo | null {
  const program = programOf(agent.agent) ?? programOf(agent.model)
  if (program) return logoOf(`acp:${program.id}`)
  if (agent.kind === 'harness' || !agent.model) return null
  const provider = modelProvider(agent.model)
  return provider ? logoOf(provider) : null
}

/** The logo of an agent known only by the name it goes by, such as "Claude Code · Mo". */
export function agentLogoNamed(name: string): AILogo | null {
  return agentLogo({ agent: name.split(OWNER_SEPARATOR)[0] })
}
