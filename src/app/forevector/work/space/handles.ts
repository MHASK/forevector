/**
 * Forevector: task numbers and space keys. Two copies offline may both give out the same number;
 * nothing is rewritten when they meet: at read, the task made first (then the lower id) keeps it,
 * and the others take the next numbers no task holds, in the same order on every copy.
 */
import type { TaskId, TaskRecord } from '../types'

type Numbered = Pick<TaskRecord, 'seq' | 'createdAt'>

function compareIds(a: string, b: string): number {
  if (a === b) return 0
  return a < b ? -1 : 1
}

/** Each task's number as handles show it, clashes settled. */
export function taskNumbers(tasks: ReadonlyMap<TaskId, Numbered>): Map<TaskId, number> {
  const ordered = [...tasks].toSorted(
    ([a, left], [b, right]) =>
      left.seq - right.seq || left.createdAt - right.createdAt || compareIds(a, b)
  )
  const numbers = new Map<TaskId, number>()
  const taken = new Set<number>()
  const clashing: TaskId[] = []
  let highest = 0
  for (const [id, { seq }] of ordered) {
    highest = Math.max(highest, seq)
    if (taken.has(seq)) clashing.push(id)
    else {
      taken.add(seq)
      numbers.set(id, seq)
    }
  }
  for (const id of clashing) numbers.set(id, ++highest)
  return numbers
}

/** The number a new task takes: above every number a task holds or shows. */
export function nextTaskNumber(numbers: ReadonlyMap<TaskId, number>): number {
  let highest = 0
  for (const seq of numbers.values()) highest = Math.max(highest, seq)
  return highest + 1
}

/**
 * A project space's key for its task handles, from the project's name: the initials of several
 * words, or the first three letters of one, in capitals ("Brand kit" → BK, "Logos" → LOG). Names
 * with too few Latin letters get PR.
 */
export function projectKey(name: string): string {
  const words =
    name
      .normalize('NFKD')
      .replaceAll(/\p{M}/gu, '')
      .toUpperCase()
      .match(/[A-Z]+/g) ?? []
  const key =
    words.length > 1
      ? words
          .map((word) => word[0])
          .join('')
          .slice(0, 4)
      : (words[0] ?? '').slice(0, 3)
  return key.length >= 2 ? key : 'PR'
}
