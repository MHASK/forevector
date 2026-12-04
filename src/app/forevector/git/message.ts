/**
 * Forevector: a commit's message as Tomadora writes it into a person's repository: a one-line
 * subject, an optional body, then trailers git and forges read. Everyone who edited since the last
 * commit is a `Co-authored-by`, people and agents alike ("Codex · Nblessing"); a saved version
 * carries its title in `Tomadora-Version`, so the history panel can tell versions from
 * checkpoints without tags.
 */

/** The longest subject kept; git shows the first line, and forges cut it near here. */
const MAX_SUBJECT = 200

export interface CoAuthor {
  /** As people see them: "Maya", or an agent with its owner, "Claude Code · Mo". */
  readonly name: string
  /** Known for people who shared it, such as a Cloud account's; agents have none. */
  readonly email?: string | null
}

export interface CommitMessageInput {
  readonly subject: string
  readonly body?: string | null
  readonly coAuthors?: readonly CoAuthor[]
  /** The commit's author, left out of the co-authors. */
  readonly author?: CoAuthor | null
  /** A named version's title. */
  readonly version?: string | null
  /** The board task the commit belongs to. */
  readonly task?: string | null
}

/** One line: line breaks and runs of spaces become one space. */
function oneLine(text: string): string {
  return text.replaceAll(/\s+/gu, ' ').trim()
}

function sameAuthor(a: CoAuthor, b: CoAuthor): boolean {
  if (a.email && b.email) return a.email.toLowerCase() === b.email.toLowerCase()
  return oneLine(a.name).toLowerCase() === oneLine(b.name).toLowerCase()
}

function coAuthorLine(coAuthor: CoAuthor): string {
  const name = oneLine(coAuthor.name).replaceAll(/[<>]/gu, '')
  const email = coAuthor.email ? oneLine(coAuthor.email).replaceAll(/[<>]/gu, '') : ''
  return email ? `Co-authored-by: ${name} <${email}>` : `Co-authored-by: ${name}`
}

/** The co-authors once each, in the order they came, without the author or blank names. */
export function distinctCoAuthors(
  coAuthors: readonly CoAuthor[],
  author: CoAuthor | null = null
): CoAuthor[] {
  const kept: CoAuthor[] = []
  for (const coAuthor of coAuthors) {
    if (!oneLine(coAuthor.name)) continue
    if (author && sameAuthor(coAuthor, author)) continue
    if (kept.some((other) => sameAuthor(other, coAuthor))) continue
    kept.push(coAuthor)
  }
  return kept
}

/** The whole message, as `git commit -m` would take it. */
export function commitMessage(input: CommitMessageInput): string {
  const subject = oneLine(input.subject).slice(0, MAX_SUBJECT) || 'Update'
  const parts = [subject]
  const body = input.body?.trim()
  if (body) parts.push(body)
  const trailers = distinctCoAuthors(input.coAuthors ?? [], input.author ?? null).map(coAuthorLine)
  const version = input.version ? oneLine(input.version) : ''
  if (version) trailers.push(`Tomadora-Version: ${version}`)
  const task = input.task ? oneLine(input.task) : ''
  if (task) trailers.push(`Tomadora-Task: ${task}`)
  if (trailers.length > 0) parts.push(trailers.join('\n'))
  return `${parts.join('\n\n')}\n`
}
