import type { Component } from 'vue'
import IconAnthropic from '~icons/ai/anthropic'
import IconAntigravity from '~icons/ai/antigravity'
import IconClaudeCode from '~icons/ai/claudecode'
import IconCodex from '~icons/ai/codex'
import IconCursor from '~icons/ai/cursor'
import IconDeepSeek from '~icons/ai/deepseek'
import IconGemini from '~icons/ai/gemini'
import IconGeminiCLI from '~icons/ai/geminicli'
import IconGrok from '~icons/ai/grok'
import IconLMStudio from '~icons/ai/lmstudio'
import IconMiniMax from '~icons/ai/minimax'
import IconOllama from '~icons/ai/ollama'
import IconOpenAI from '~icons/ai/openai'
import IconOpenRouter from '~icons/ai/openrouter'
import IconZai from '~icons/ai/zai'

import type { AILogo } from '@/app/forevector/ai/agent-logo'

/** Forevector: each AI system's logo as the app draws it in its interface (`agent-logo.ts`). */
export const AI_LOGO_ICONS: Readonly<Record<AILogo, Component>> = {
  anthropic: IconAnthropic,
  antigravity: IconAntigravity,
  claudecode: IconClaudeCode,
  codex: IconCodex,
  cursor: IconCursor,
  deepseek: IconDeepSeek,
  gemini: IconGemini,
  geminicli: IconGeminiCLI,
  grok: IconGrok,
  lmstudio: IconLMStudio,
  minimax: IconMiniMax,
  ollama: IconOllama,
  openai: IconOpenAI,
  openrouter: IconOpenRouter,
  zai: IconZai
}
