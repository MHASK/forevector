/**
 * Forevector: which steps an agent takes only once the person allows them (plan section 6.5):
 * archiving files, moving them between projects, moving more than ten files to a stage at once,
 * assigning people to a task, handing a task to another agent run, closing a document without
 * saving it, and saving one to a path. Everything else runs without asking: it is undone with
 * the same tool, and every write is kept in the file's or the task's history.
 */
import { isRecord, type UnknownRecord } from '@open-pencil/std/records'

/** The kinds of step that ask first, each with its own question. */
export const WORK_RISKS = [
  'archive',
  'move-project',
  'bulk-stage',
  'assign-people',
  'start-agent',
  'discard-changes',
  'save-to-path'
] as const
export type WorkRiskKind = (typeof WORK_RISKS)[number]

/** Past this many files, moving them to a stage asks first. */
export const BULK_STAGE_LIMIT = 10

/** What a step asks the person: its kind and how many things it touches. */
export interface WorkRisk {
  kind: WorkRiskKind
  count: number
}

function count(value: unknown): number {
  return Array.isArray(value) ? value.length : 0
}

function names(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : []
}

/**
 * Whether a call of `tool` with `args` asks the person first, and what it asks. `assigned` is who
 * a task already has, so assigning only those again, or only the person the agent works for
 * (`me`), asks nothing.
 */
export function classifyWorkRisk(
  tool: string,
  args: unknown,
  assigned: readonly string[] = []
): WorkRisk | null {
  const input: UnknownRecord = isRecord(args) ? args : {}
  switch (tool) {
    case 'archive_files':
      return input.archived === false ? null : { kind: 'archive', count: count(input.file_ids) }
    case 'move_files':
      return { kind: 'move-project', count: count(input.file_ids) }
    case 'set_file_stage': {
      const files = count(input.file_ids)
      return files > BULK_STAGE_LIMIT ? { kind: 'bulk-stage', count: files } : null
    }
    case 'create_task':
    case 'update_task': {
      const added = names(input.assignees).filter(
        (person) => person !== 'me' && !assigned.includes(person)
      )
      return added.length > 0 ? { kind: 'assign-people', count: added.length } : null
    }
    case 'start_agent_task':
    // Forevector versions: an outside agent taking a task asks as handing it to an agent does.
    case 'claim_task':
      return { kind: 'start-agent', count: 1 }
    case 'close_document':
      return input.unsaved === 'discard' ? { kind: 'discard-changes', count: 1 } : null
    case 'save_document':
      return typeof input.path === 'string' && input.path.length > 0
        ? { kind: 'save-to-path', count: 1 }
        : null
    default:
      return null
  }
}
