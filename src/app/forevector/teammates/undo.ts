/**
 * Forevector: an outside agent's undo steps carry its name, "Claude Code: render", so the Edit
 * menu, the history, and the agent's own `undo` say whose step is on top. The tool runner labels
 * a step `<source>: <tool>` (`src/app/ai/tools/runner.ts`); each name an agent labelled with is
 * kept here, so automation still knows the step as an agent's (`isAutomationUndoLabel`) and an
 * agent's `undo` takes back only its own steps.
 */

/** Every name an agent's steps were labelled with in this app. */
const agentSources = new Set<string>()

/** What `agentName`'s steps are labelled with; remembered as an agent's from now on. */
export function agentUndoSource(agentName: string): string {
  agentSources.add(agentName)
  return agentName
}

/** Whether `label` is a step an outside agent made, by any name it went by. */
export function isAgentUndoLabel(label: string | null): boolean {
  if (!label) return false
  for (const source of agentSources) if (label.startsWith(`${source}: `)) return true
  return false
}

/** Whether `label` is a step of the agent named `agentName`. */
export function isOwnUndoLabel(label: string | null, agentName: string): boolean {
  return label?.startsWith(`${agentName}: `) === true
}
