/**
 * Forevector: where a Tomadora branch lives in git (user, 2026-12-04: task branches are pushed
 * automatically once they have commits). A person's task branch is
 * `refs/heads/tomadora/<slug>-<branch id>`, an agent's `refs/heads/agents/<agent>/<slug>-<branch
 * id>`. The branch id keeps two branches with one name apart, and the name stays the same for the
 * branch's life, so phase 3's push of each ref to `origin` after every commit on it needs nothing
 * more than this name. Main is whatever branch the repository has checked out.
 */

const MAX_SLUG = 48

/** A ref-safe slug: lowercase letters, digits and single dashes. */
export function refSlug(text: string): string {
  const slug = text
    .normalize('NFKD')
    .replaceAll(/[̀-ͯ]/gu, '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, '-')
    .replaceAll(/^-+|-+$/gu, '')
    .slice(0, MAX_SLUG)
    .replace(/-+$/u, '')
  return slug || 'branch'
}

export interface BranchRefInput {
  /** The branch's own id, which never changes. */
  readonly id: string
  /** Its name as people see it. */
  readonly name: string
  /** The agent whose branch it is, as "codex"; null for a person's. */
  readonly agent?: string | null
}

/** The full ref of a Tomadora branch in the file's repository. */
export function branchRefName(branch: BranchRefInput): string {
  const leaf = `${refSlug(branch.name)}-${refSlug(branch.id)}`
  return branch.agent
    ? `refs/heads/agents/${refSlug(branch.agent)}/${leaf}`
    : `refs/heads/tomadora/${leaf}`
}

/** Whether a ref is one Tomadora makes and may commit to without checking it out. */
export function isTomadoraRef(ref: string): boolean {
  return /^refs\/heads\/(?:tomadora|agents\/[a-z0-9-]+)\/[a-z0-9-]+$/u.test(ref)
}
