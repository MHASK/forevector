import anthropic from '~icons/ai/anthropic?raw'
import antigravity from '~icons/ai/antigravity?raw'
import claudecode from '~icons/ai/claudecode?raw'
import codex from '~icons/ai/codex?raw'
import cursor from '~icons/ai/cursor?raw'
import deepseek from '~icons/ai/deepseek?raw'
import gemini from '~icons/ai/gemini?raw'
import geminicli from '~icons/ai/geminicli?raw'
import grok from '~icons/ai/grok?raw'
import lmstudio from '~icons/ai/lmstudio?raw'
import minimax from '~icons/ai/minimax?raw'
import ollama from '~icons/ai/ollama?raw'
import openai from '~icons/ai/openai?raw'
import openrouter from '~icons/ai/openrouter?raw'
import zai from '~icons/ai/zai?raw'

import { registerAgentLogo } from '@open-pencil/core/canvas'

import type { AILogo } from './agent-logo'

/**
 * Forevector: the canvas's copy of the AI logos, the same SVG files the interface draws
 * (`~icons/ai/*`, LobeHub, MIT), as their source, so agents' cursor labels and editing tabs
 * draw them as paths at any zoom and pixel density (`core/canvas/presence/agent-logos.ts`).
 */
const ART: Readonly<Record<AILogo, string>> = {
  anthropic,
  antigravity,
  claudecode,
  codex,
  cursor,
  deepseek,
  gemini,
  geminicli,
  grok,
  lmstudio,
  minimax,
  ollama,
  openai,
  openrouter,
  zai
}

let registered = false

/** Hands the logos to the canvas, once. */
export function registerAgentLogoArt(): void {
  if (registered) return
  registered = true
  for (const [id, svg] of Object.entries(ART)) registerAgentLogo(id, svg)
}
