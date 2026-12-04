/**
 * Forevector: the prompts of Home's chat and of an agent run's first message, filled from their
 * Knap templates. Unlike the review, title and summary prompts they are not offered in
 * Settings → Prompts yet.
 */
import { loadPromptEngine } from '@/app/ai/prompts/engine'
import homeTemplate from '@/app/ai/prompts/templates/home.knap.md?raw'
import kickoffTemplate from '@/app/ai/prompts/templates/task-kickoff.knap.md?raw'

import type { Task } from '../types'

/** Tags leave the lines they stood on; at most one blank line stays between paragraphs. */
function tidy(text: string): string {
  return text.replace(/\n{3,}/g, '\n\n').trim()
}

async function render(template: string, variables: Record<string, unknown>): Promise<string> {
  const engine = await loadPromptEngine()
  return tidy(await engine.renderOrThrow(template, { variables }))
}

/** Home's chat prompt: what Home shows, and the person's filter when they set one. */
export function renderHomePrompt(context: { project?: string; filter?: string } = {}) {
  return render(homeTemplate, { project: context.project ?? '', filter: context.filter ?? '' })
}

/** A layer or page as the chat links it, so the reviewer can open it. */
function targetLink(target: Task['target']): string {
  if (!target) return ''
  const id = target.nodeId ?? target.pageId
  return id ? `[${target.label}](tomadora://node/${id})` : target.label
}

/**
 * An agent run's first message: the task, where it points, the reviewer's note, and the brand.
 * Wave 1: a run started to split the task plans parts for several agents (`split`); a part of a
 * split task keeps to its frame (`part`).
 */
export function renderTaskKickoff(
  task: Pick<Task, 'handle' | 'title' | 'description' | 'target'>,
  context: { note?: string | null; brand?: string | null; split?: boolean; part?: boolean } = {}
): Promise<string> {
  return render(kickoffTemplate, {
    handle: task.handle,
    title: task.title,
    description: task.description.trim(),
    target: targetLink(task.target),
    note: context.note?.trim() ?? '',
    brand: context.brand ?? '',
    split: context.split ?? false,
    part: context.part ?? false
  })
}
