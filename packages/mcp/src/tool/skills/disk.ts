/**
 * Forevector: skills read from disk, for when the app cannot answer (`./prompts.ts`). The folders
 * are the ones the app reads on the desktop: the shared Agent Skills folder and Claude Code's,
 * Codex's and Cursor's, in the home folder and in the server's root. Only folders that hold a
 * SKILL.md count, only files inside them are listed, and a symlink must not lead out of its
 * skill. Without the app, the person's switches are unknown, so every skill found is offered.
 */
import type { Dirent } from 'node:fs'
import { lstat, open, readdir, readFile, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, relative, sep } from 'node:path'

/** The agents' folders whose `skills` folder is read, in the order a repeated name resolves. */
export const AGENT_SKILL_FOLDERS = ['.agents', '.claude', '.codex', '.cursor'] as const

const SKILL_FILE = 'SKILL.md'
const MAX_FILES = 100
const MAX_DEPTH = 4
const MAX_SKILL_BYTES = 256 * 1024
export const MAX_DISK_FILE_BYTES = 256 * 1024

export interface DiskSkill {
  name: string
  description: string
  instructions: string
  userInvocable: boolean
  /** The folder it was found in, as the person would write it (`~/.claude/skills/grid`). */
  location: string
  dir: string
  files: string[]
}

const FRONTMATTER = /^﻿?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/
const FIELD = /^([A-Za-z][\w-]*):[ \t]*(.*)$/

function unquote(value: string): string {
  const quoted = /^(["'])([\s\S]*)\1$/.exec(value)
  if (!quoted) return value
  const body = quoted[2]
  if (quoted[1] === "'") return body.replaceAll("''", "'")
  try {
    const parsed = JSON.parse(`"${body}"`) as unknown
    return typeof parsed === 'string' ? parsed : body
  } catch {
    return body
  }
}

/**
 * A SKILL.md's frontmatter as `key: value` lines, indented lines continuing the value above, and
 * `>` or `|` block values folded into one line: enough for a name and a description, which is
 * all a prompt needs. The app reads skills with a full YAML parser.
 */
export function readSkillFrontmatter(
  text: string
): { fields: Record<string, string | undefined>; body: string } | null {
  const match = FRONTMATTER.exec(text)
  if (!match) return null
  const fields: Record<string, string | undefined> = {}
  let key: string | null = null
  for (const line of match[1].split(/\r?\n/)) {
    const field = FIELD.exec(line)
    if (field) {
      key = field[1]
      const value = field[2].trim()
      fields[key] = /^[>|][+-]?$/.test(value) ? '' : value
    } else if (key !== null && /^\s+\S/.test(line)) {
      fields[key] = `${fields[key] ?? ''} ${line.trim()}`.trim()
    }
  }
  for (const [name, value] of Object.entries(fields)) {
    if (value !== undefined) fields[name] = unquote(value)
  }
  return { fields, body: text.slice(match[0].length) }
}

/** A skill from its SKILL.md and folder name, or null when it has no description. */
export function diskSkillFrom(
  text: string,
  folder: string,
  where: { location: string; dir: string; files: string[] }
): DiskSkill | null {
  const read = readSkillFrontmatter(text)
  if (!read) return null
  const description = read.fields.description?.trim() ?? ''
  if (!description) return null
  return {
    name: read.fields.name?.trim() || folder,
    description,
    instructions: read.body.trim(),
    userInvocable: read.fields['user-invocable'] !== 'false',
    ...where
  }
}

/** The real path of `path` when it stays inside `root`, else null. */
async function inside(root: string, path: string): Promise<string | null> {
  try {
    const real = await realpath(path)
    const from = relative(root, real)
    return from === '' || (!from.startsWith('..') && !from.startsWith(sep)) ? real : null
  } catch {
    return null
  }
}

/** Folder entries in name order; `readdir` gives them in no set order. */
function byName(entries: Dirent[]): Dirent[] {
  return entries.slice().sort((a, b) => a.name.localeCompare(b.name))
}

/** The files in a skill folder besides its SKILL.md, as paths relative to it, in name order. */
async function listFiles(dir: string): Promise<string[]> {
  const found: string[] = []
  async function walk(folder: string, depth: number): Promise<void> {
    if (depth > MAX_DEPTH || found.length >= MAX_FILES) return
    const entries = await readdir(folder, { withFileTypes: true }).catch((): Dirent[] => [])
    for (const entry of byName(entries)) {
      if (found.length >= MAX_FILES) return
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
      const path = join(folder, entry.name)
      const info = await stat(path).catch(() => null)
      if (!info) continue
      if (info.isDirectory()) await walk(path, depth + 1)
      else if (info.isFile() && (await inside(dir, path))) {
        const name = relative(dir, path).split(sep).join('/')
        if (name !== SKILL_FILE) found.push(name)
      }
    }
  }
  await walk(dir, 0)
  return found
}

async function readSkillsFolder(root: string, shown: string): Promise<DiskSkill[]> {
  const info = await lstat(root).catch(() => null)
  if (!info) return []
  const entries = await readdir(root, { withFileTypes: true }).catch((): Dirent[] => [])
  const skills: DiskSkill[] = []
  for (const entry of byName(entries)) {
    if (entry.name.startsWith('.')) continue
    const dir = join(root, entry.name)
    const skillFile = join(dir, SKILL_FILE)
    const size = (await stat(skillFile).catch(() => null))?.size
    if (size === undefined || size > MAX_SKILL_BYTES) continue
    const text = await readFile(skillFile, 'utf8').catch(() => null)
    if (text === null) continue
    const real = await realpath(dir).catch(() => dir)
    const skill = diskSkillFrom(text, entry.name, {
      location: `${shown}/${entry.name}`,
      dir: real,
      files: await listFiles(real)
    })
    if (skill) skills.push(skill)
  }
  return skills
}

/**
 * Every skill in the agents' folders: the server's root's first, as a project's skills win over
 * personal ones, then the home folder's. A repeated name resolves to the first.
 */
export async function readDiskSkills(
  root: string | null,
  home: string = homedir()
): Promise<DiskSkill[]> {
  const places: { dir: string; shown: string }[] = []
  if (root && root !== home) {
    for (const agent of AGENT_SKILL_FOLDERS) {
      places.push({ dir: join(root, agent, 'skills'), shown: `${agent}/skills` })
    }
  }
  for (const agent of AGENT_SKILL_FOLDERS) {
    places.push({ dir: join(home, agent, 'skills'), shown: `~/${agent}/skills` })
  }
  const seen = new Set<string>()
  const skills: DiskSkill[] = []
  for (const place of places) {
    for (const skill of await readSkillsFolder(place.dir, place.shown)) {
      if (seen.has(skill.name)) continue
      seen.add(skill.name)
      skills.push(skill)
    }
  }
  return skills
}

/** One of a disk skill's listed files, at most `MAX_DISK_FILE_BYTES` of it. */
export async function readDiskSkillFile(skill: DiskSkill, path: string): Promise<string> {
  if (!skill.files.includes(path)) {
    throw new Error(`"${path}" is not in skill "${skill.name}".`)
  }
  const real = await inside(skill.dir, join(skill.dir, ...path.split('/')))
  if (!real) throw new Error(`"${path}" is not in skill "${skill.name}".`)
  const handle = await open(real, 'r')
  try {
    const buffer = Buffer.alloc(MAX_DISK_FILE_BYTES)
    const { bytesRead } = await handle.read(buffer, 0, MAX_DISK_FILE_BYTES, 0)
    return buffer.subarray(0, bytesRead).toString('utf8')
  } finally {
    await handle.close()
  }
}
