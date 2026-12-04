import * as v from 'valibot'
import { stringify as stringifyYAML } from 'yaml'
import type * as Y from 'yjs'

/**
 * Forevector: team skills, kept in a project space's Yjs document beside its tasks, so they reach
 * every member peer to peer and through the server's copy of the space. One root map, keyed by
 * the skill's name:
 *
 * ```
 * teamSkills   Y.Map<name, { name, skillFile, files: { path: text }, by, at }>
 * ```
 *
 * A share writes the whole record, so two members sharing the same name keep the later one;
 * taking a skill back deletes its key. Every record read is checked, since a peer on another
 * build may have written it, and what does not pass reads as absent. Records are small: a
 * SKILL.md and a few text files, within `TEAM_SKILL_MAX_BYTES`, so a space stays well under the
 * server's cap.
 */
import { isSkill, skillFromFolder } from '@/app/ai/skills/folder'
import type { Skill, SkillScan } from '@/app/ai/skills/types'

/** The root the team's skills live under in a space's document. */
export const TEAM_SKILLS_ROOT = 'teamSkills'

/** The most one shared skill may hold, its SKILL.md and files together. */
export const TEAM_SKILL_MAX_BYTES = 64 * 1024

/** The most files besides its SKILL.md a shared skill keeps. */
export const TEAM_SKILL_MAX_FILES = 12

const teamSkillSchema = v.object({
  name: v.pipe(v.string(), v.minLength(1), v.maxLength(64)),
  skillFile: v.string(),
  files: v.record(v.string(), v.string()),
  by: v.string(),
  at: v.number()
})

export type TeamSkillRecord = v.InferOutput<typeof teamSkillSchema>

export function teamSkillsRoot(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap(TEAM_SKILLS_ROOT)
}

/** The team's skills a space holds, by name, in name order. */
export function readTeamSkillRecords(doc: Y.Doc): TeamSkillRecord[] {
  const records: TeamSkillRecord[] = []
  for (const [name, value] of teamSkillsRoot(doc)) {
    const parsed = v.safeParse(teamSkillSchema, value)
    if (parsed.success && parsed.output.name === name) records.push(parsed.output)
  }
  return records.toSorted((a, b) => a.name.localeCompare(b.name))
}

/** The skill a record holds, found under the space's name, or why it holds none. */
export function teamSkillsFromRecords(
  records: readonly TeamSkillRecord[],
  location: string
): SkillScan {
  const scan: SkillScan = { skills: [], problems: [] }
  for (const record of records) {
    const files = Object.keys(record.files).toSorted()
    const entry = skillFromFolder({
      source: 'team',
      folder: record.name,
      location: `${location}/${record.name}`,
      skillFile: record.skillFile,
      files,
      readFile: (path) => {
        const text = Object.hasOwn(record.files, path) ? record.files[path] : undefined
        return text === undefined
          ? Promise.reject(new Error(`"${path}" is not in skill "${record.name}".`))
          : Promise.resolve(text)
      }
    })
    if (isSkill(entry)) scan.skills.push(entry)
    else scan.problems.push(entry)
  }
  return scan
}

/** A skill's SKILL.md written back from what it says about itself. */
export function skillFileOf(skill: Skill): string {
  const frontmatter: Record<string, string | boolean> = {
    name: skill.name,
    description: skill.description
  }
  if (!skill.modelInvocable) frontmatter['disable-model-invocation'] = true
  if (!skill.userInvocable) frontmatter['user-invocable'] = false
  return `---\n${stringifyYAML(frontmatter).trimEnd()}\n---\n\n${skill.instructions.trim()}\n`
}

const byteLength = (text: string) => new TextEncoder().encode(text).length

export type TeamSkillDraft =
  | { ok: true; record: TeamSkillRecord; skipped: string[] }
  | { ok: false; reason: 'too-large' }

/**
 * The record that shares `skill`: its SKILL.md, then as many of its text files as fit, in the
 * order it lists them. Files that cannot be read or do not fit are skipped and named.
 */
export async function teamSkillRecord(
  skill: Skill,
  stamp: { by: string; at: number }
): Promise<TeamSkillDraft> {
  const skillFile = skillFileOf(skill)
  let used = byteLength(skillFile)
  if (used > TEAM_SKILL_MAX_BYTES) return { ok: false, reason: 'too-large' }
  const files: Record<string, string> = {}
  const skipped: string[] = []
  for (const path of skill.files) {
    if (Object.keys(files).length >= TEAM_SKILL_MAX_FILES) {
      skipped.push(path)
      continue
    }
    const text = await skill.readFile(path).catch(() => null)
    const size = text === null ? Infinity : byteLength(text)
    if (text === null || used + size > TEAM_SKILL_MAX_BYTES) {
      skipped.push(path)
      continue
    }
    files[path] = text
    used += size
  }
  return { ok: true, record: { name: skill.name, skillFile, files, ...stamp }, skipped }
}

export function writeTeamSkill(doc: Y.Doc, record: TeamSkillRecord, origin?: unknown): void {
  doc.transact(() => teamSkillsRoot(doc).set(record.name, record), origin)
}

export function removeTeamSkill(doc: Y.Doc, name: string, origin?: unknown): void {
  doc.transact(() => teamSkillsRoot(doc).delete(name), origin)
}
