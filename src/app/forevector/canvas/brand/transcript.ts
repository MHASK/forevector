/**
 * An agent run's output as the chat shows it. What the agent says stays text; the tools it calls
 * fold into step blocks named for what they do ("Reading", "Editing"), as a design chat shows the
 * work between its answers; and the files it changed are listed where the turn ends, each one an
 * artboard the chat can show on the canvas.
 *
 * The bridge writes a tool call as `› Edit Home.dc.html`: the tool's name, then the file or
 * pattern it worked on, relative to the project folder.
 */
import { compact, uniq } from 'es-toolkit'

import { fvMessages } from '@/app/forevector/messages'

const steps = fvMessages.agent.steps

/** What each of an agent's tools does, as the step's label says it. */
const TOOL_VERBS: Record<string, string> = {
  Read: steps.reading,
  LS: steps.reading,
  NotebookRead: steps.reading,
  Edit: steps.editing,
  MultiEdit: steps.editing,
  Write: steps.editing,
  NotebookEdit: steps.editing,
  Glob: steps.searching,
  Grep: steps.searching,
  WebSearch: steps.searching,
  WebFetch: steps.fetching,
  Bash: steps.running,
  TodoWrite: steps.planning,
  Task: steps.delegating,
  Agent: steps.delegating
}

/** The tools whose target is a file they changed. */
const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit'])

export interface ToolCall {
  tool: string
  target: string
}

export interface StepCall {
  verb: string
  target: string
}

export type TranscriptBlock =
  | { kind: 'text'; text: string }
  | { kind: 'steps'; label: string; calls: StepCall[] }

/** A tool line from the bridge, or null for a line of what the agent says. */
export function toolCall(line: string): ToolCall | null {
  if (!line.startsWith('›')) return null
  const [tool = '', ...rest] = line.slice(1).trim().split(' ')
  return tool ? { tool, target: rest.join(' ') } : null
}

export function stepVerb(tool: string): string {
  return TOOL_VERBS[tool] ?? tool
}

/** A run of steps is named by what it did, each kind of work once: "Reading, Editing". */
function stepsLabel(calls: StepCall[]): string {
  return uniq(calls.map((call) => call.verb)).join(', ')
}

export function transcript(lines: string[]): TranscriptBlock[] {
  const blocks: TranscriptBlock[] = []
  for (const line of lines) {
    const call = toolCall(line)
    const last = blocks.at(-1)
    if (call) {
      const step = { verb: stepVerb(call.tool), target: call.target }
      if (last?.kind === 'steps') last.calls.push(step)
      else blocks.push({ kind: 'steps', label: '', calls: [step] })
    } else if (last?.kind === 'text') {
      last.text += `\n${line}`
    } else if (line.trim()) {
      blocks.push({ kind: 'text', text: line })
    }
  }
  for (const block of blocks) if (block.kind === 'steps') block.label = stepsLabel(block.calls)
  return blocks
}

/** The files a run changed, each once, in the order it first changed them. */
export function editedFiles(lines: string[]): string[] {
  const calls = compact(lines.map(toolCall))
  return uniq(compact(calls.filter((call) => EDIT_TOOLS.has(call.tool)).map((call) => call.target)))
}
