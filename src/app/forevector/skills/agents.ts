/**
 * Forevector: the app's skills for agents outside it. The MCP server offers each skill the chat
 * offers, uploaded, the team's, in a folder or built in, as a prompt, and its SKILL.md and files
 * as resources (`packages/mcp/src/tool/skills/`); it asks the app for them with these commands,
 * so every agent gets the same skills as the app's own chat, the person's switches applied.
 *
 * - `get_skills`: every skill on, by name: its description, where it comes from, its files, and
 *   whether a person may run it by name.
 * - `get_skill`: one skill's instructions and files.
 * - `get_skill_file`: one of a skill's files, as listed, at most 64,000 characters.
 */
import * as v from 'valibot'

import type { Skill } from '@/app/ai/skills/types'
import type { AutomationTarget } from '@/app/automation/bridge/target'

/** Long enough for any reference a skill keeps, short of flooding an agent's context. */
export const SKILL_FILE_MAX_LENGTH = 64_000

const nameSchema = v.pipe(v.string(), v.minLength(1), v.maxLength(200))

const listArgsSchema = v.looseObject({})
const skillArgsSchema = v.looseObject({ name: nameSchema })
const fileArgsSchema = v.looseObject({ name: nameSchema, path: v.pipe(v.string(), v.minLength(1)) })

/** A skill as agents outside the app see it listed. */
export interface SkillForAgents {
  name: string
  description: string
  source: Skill['source']
  files: readonly string[]
  /** A person may run it by name, which is what a prompt is for. */
  userInvocable: boolean
}

export function skillForAgents(skill: Skill): SkillForAgents {
  return {
    name: skill.name,
    description: skill.description,
    source: skill.source,
    files: skill.files,
    userInvocable: skill.userInvocable
  }
}

function invalid(command: string, issues: v.BaseIssue<unknown>[]): Error {
  return new Error(`Invalid ${command} arguments: ${v.summarize(issues as [v.BaseIssue<unknown>])}`)
}

/** The skills on now, read again first so a teammate's share or a new folder shows. */
async function enabledSkillsNow(): Promise<readonly Skill[]> {
  const { appSkillLibrary } = await import('@/app/ai/skills/library')
  await appSkillLibrary.refresh()
  return appSkillLibrary.enabled()
}

function skillNamed(skills: readonly Skill[], name: string): Skill {
  const skill = skills.find((entry) => entry.name === name)
  if (skill) return skill
  const names = skills.map((entry) => entry.name).join(', ')
  throw new Error(`No skill named "${name}" is on in Tomadora. On: ${names || 'none'}.`)
}

/** The bridge commands, spread into `createAutomationCommandHandlers`' table. */
export function createSkillHandlers() {
  async function handleGetSkills(_target: AutomationTarget, args: unknown): Promise<unknown> {
    const parsed = v.safeParse(listArgsSchema, args ?? {})
    if (!parsed.success) throw invalid('get_skills', parsed.issues)
    const skills = await enabledSkillsNow()
    return { ok: true, result: { skills: skills.map(skillForAgents) } }
  }

  async function handleGetSkill(_target: AutomationTarget, args: unknown): Promise<unknown> {
    const parsed = v.safeParse(skillArgsSchema, args ?? {})
    if (!parsed.success) throw invalid('get_skill', parsed.issues)
    const skill = skillNamed(await enabledSkillsNow(), parsed.output.name)
    return { ok: true, result: { ...skillForAgents(skill), instructions: skill.instructions } }
  }

  async function handleGetSkillFile(_target: AutomationTarget, args: unknown): Promise<unknown> {
    const parsed = v.safeParse(fileArgsSchema, args ?? {})
    if (!parsed.success) throw invalid('get_skill_file', parsed.issues)
    const { name, path } = parsed.output
    const skill = skillNamed(await enabledSkillsNow(), name)
    // Only listed files: a path an agent makes up must not reach the file system.
    if (!skill.files.includes(path)) {
      throw new Error(
        `"${path}" is not in skill "${name}". Its files: ${skill.files.join(', ') || 'none'}.`
      )
    }
    let text: string
    try {
      text = await skill.readFile(path)
    } catch (error) {
      // The reader's message can name places on disk an agent has no need to see.
      console.warn('Could not read a skill file', error)
      throw new Error(`Could not read "${path}" in skill "${name}".`)
    }
    const truncated = text.length > SKILL_FILE_MAX_LENGTH
    return {
      ok: true,
      result: {
        name,
        path,
        text: truncated ? text.slice(0, SKILL_FILE_MAX_LENGTH) : text,
        ...(truncated && { truncated })
      }
    }
  }

  return {
    get_skills: handleGetSkills,
    get_skill: handleGetSkill,
    get_skill_file: handleGetSkillFile
  }
}
