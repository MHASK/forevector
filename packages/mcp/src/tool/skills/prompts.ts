/**
 * Forevector: the app's skills as MCP prompts and resources, so every agent gets the skills the
 * app's own chat has, uploaded, shared by the team, in a folder or built in, with the person's
 * switches applied. The app is the source: the server asks it over the bridge (`get_skills`,
 * `get_skill`, `get_skill_file`, in the app's `src/app/forevector/skills/agents.ts`). When the app
 * does not answer (closed, or no file open), the server reads the agents' skills folders from
 * disk itself (`./disk.ts`) and each prompt's description says so.
 *
 * Resources: each skill's SKILL.md and files (`tomadora://skills/<name>/<path>`), the open file's
 * design memory (`tomadora://design-memory`) and the team's brand guide (`tomadora://brand`).
 * The lists are read again every minute once a client has listed them, and a change is announced
 * with `list_changed`.
 */
import {
  ProtocolError,
  ProtocolErrorCode,
  ResourceNotFoundError,
  type GetPromptResult,
  type McpServer,
  type Prompt,
  type ReadResourceResult,
  type Resource,
  type ServerContext
} from '@modelcontextprotocol/server'
import * as v from 'valibot'

import { errorMessage } from '@open-pencil/std/errors'
import { isRecord } from '@open-pencil/std/records'

import { sendCommand, type RPCSender } from '#mcp/tool/rpc'
import { readDiskSkillFile, readDiskSkills, type DiskSkill } from '#mcp/tool/skills/disk'

export const SKILL_URI_PREFIX = 'tomadora://skills/'
export const DESIGN_MEMORY_URI = 'tomadora://design-memory'
export const BRAND_URI = 'tomadora://brand'

/** How often a client's lists are read again to announce a change. */
export const SKILLS_POLL_MS = 60_000

/** The most resources listed, so a folder of many files does not flood a client. */
const MAX_RESOURCES = 500

const listedSchema = v.object({
  name: v.string(),
  description: v.string(),
  source: v.optional(v.string()),
  files: v.array(v.string()),
  userInvocable: v.optional(v.boolean(), true)
})
const listSchema = v.object({ skills: v.array(listedSchema) })
const skillSchema = v.object({ ...listedSchema.entries, instructions: v.string() })
const fileSchema = v.object({ text: v.string(), truncated: v.optional(v.boolean()) })

type ListedSkill = v.InferOutput<typeof listedSchema>

/** Where the skills came from: the app, or the folders on disk when it did not answer. */
type SkillListing =
  | { from: 'app'; skills: ListedSkill[] }
  | { from: 'disk'; skills: DiskSkill[]; reason: string }

export interface SkillServerOptions {
  sendRPC: RPCSender
  /** The server's root, whose agents' skills folders are read when the app does not answer. */
  root: string | null
  agent: (meta: Record<string, unknown> | undefined) => unknown
  /** The home folder, for tests. */
  home?: string
  pollMs?: number
}

export function skillURI(name: string, path = 'SKILL.md'): string {
  return `${SKILL_URI_PREFIX}${encodeURIComponent(name)}/${path.split('/').map(encodeURIComponent).join('/')}`
}

/** A skill resource's skill and file, or null for another URI. */
export function parseSkillURI(uri: string): { name: string; path: string } | null {
  if (!uri.startsWith(SKILL_URI_PREFIX)) return null
  const [name, ...path] = uri.slice(SKILL_URI_PREFIX.length).split('/')
  if (!name || !path.length || path.some((part) => !part)) return null
  try {
    return { name: decodeURIComponent(name), path: path.map(decodeURIComponent).join('/') }
  } catch {
    return null
  }
}

/** A SKILL.md written back from a skill's description and instructions. */
export function skillFileText(skill: { name: string; description: string; instructions: string }) {
  return `---\nname: ${skill.name}\ndescription: ${JSON.stringify(skill.description)}\n---\n\n${skill.instructions.trim()}\n`
}

const DISK_NOTE = 'Read from disk: Tomadora did not answer, so its own and team skills are missing.'

/** The text a prompt sends: the request, then the skill's instructions and where its files are. */
export function skillPromptText(
  skill: { name: string; instructions: string; files: readonly string[] },
  request: string | undefined
): string {
  const parts = [`Use the "${skill.name}" skill for this.`]
  if (request?.trim()) parts.push(`Request: ${request.trim()}`)
  parts.push(`<skill name="${skill.name}">\n${skill.instructions.trim()}\n</skill>`)
  if (skill.files.length) {
    const files = skill.files.map((path) => `- ${skillURI(skill.name, path)}`).join('\n')
    parts.push(
      `The skill's files are MCP resources; read one when the instructions point to it:\n${files}`
    )
  }
  return parts.join('\n\n')
}

export function createSkillServer(options: SkillServerOptions) {
  const { sendRPC, root, agent } = options
  const meta = (ctx: ServerContext | undefined) => agent(ctx?.mcpReq._meta)

  async function listing(ctx?: ServerContext): Promise<SkillListing> {
    try {
      const res = await sendCommand(sendRPC, 'get_skills', { agent: meta(ctx) })
      return { from: 'app', skills: v.parse(listSchema, res.result).skills }
    } catch (error) {
      return {
        from: 'disk',
        skills: await readDiskSkills(root, options.home),
        reason: errorMessage(error)
      }
    }
  }

  async function listPrompts(ctx?: ServerContext): Promise<{ prompts: Prompt[] }> {
    const found = await listing(ctx)
    const prompts = found.skills
      .filter((skill) => skill.userInvocable)
      .map((skill): Prompt => ({
        name: skill.name,
        description:
          found.from === 'disk' ? `${skill.description} (${DISK_NOTE})` : skill.description,
        arguments: [{ name: 'request', description: 'What to do with the skill', required: false }]
      }))
    return { prompts }
  }

  /** One skill, its instructions included, from the app or else from disk. */
  async function skillNamed(
    name: string,
    ctx?: ServerContext
  ): Promise<{ skill: v.InferOutput<typeof skillSchema>; disk: DiskSkill | null }> {
    let appError: unknown
    try {
      const res = await sendCommand(sendRPC, 'get_skill', { name, agent: meta(ctx) })
      return { skill: v.parse(skillSchema, res.result), disk: null }
    } catch (error) {
      appError = error
    }
    const disk = (await readDiskSkills(root, options.home)).find((skill) => skill.name === name)
    if (!disk) {
      throw new ProtocolError(
        ProtocolErrorCode.InvalidParams,
        `No skill named "${name}": ${errorMessage(appError)}`
      )
    }
    return { skill: { ...disk, source: 'disk' }, disk }
  }

  async function getPrompt(
    name: string,
    args: Record<string, string> | undefined,
    ctx?: ServerContext
  ): Promise<GetPromptResult> {
    const { skill, disk } = await skillNamed(name, ctx)
    return {
      description: disk ? `${skill.description} (${DISK_NOTE})` : skill.description,
      messages: [
        { role: 'user', content: { type: 'text', text: skillPromptText(skill, args?.request) } }
      ]
    }
  }

  async function listResources(ctx?: ServerContext): Promise<{ resources: Resource[] }> {
    const found = await listing(ctx)
    const resources: Resource[] = [
      {
        uri: DESIGN_MEMORY_URI,
        name: 'design-memory',
        title: 'Design memory',
        description:
          'The open file’s design memory in Tomadora: the rules and style references agents follow.',
        mimeType: 'application/json'
      },
      {
        uri: BRAND_URI,
        name: 'brand',
        title: 'Brand guide',
        description: 'The team’s brand guide: colours, type, voice and components, as Markdown.',
        mimeType: 'text/markdown'
      }
    ]
    for (const skill of found.skills) {
      const note = found.from === 'disk' ? ` (${DISK_NOTE})` : ''
      resources.push({
        uri: skillURI(skill.name),
        name: `${skill.name}/SKILL.md`,
        title: skill.name,
        description: `${skill.description}${note}`,
        mimeType: 'text/markdown'
      })
      for (const path of skill.files) {
        resources.push({
          uri: skillURI(skill.name, path),
          name: `${skill.name}/${path}`,
          description: `A file of the "${skill.name}" skill.`
        })
      }
    }
    return { resources: resources.slice(0, MAX_RESOURCES) }
  }

  async function readSkillResource(
    uri: string,
    name: string,
    path: string,
    ctx?: ServerContext
  ): Promise<ReadResourceResult> {
    if (path === 'SKILL.md') {
      const { skill } = await skillNamed(name, ctx)
      return { contents: [{ uri, mimeType: 'text/markdown', text: skillFileText(skill) }] }
    }
    try {
      const res = await sendCommand(sendRPC, 'get_skill_file', { name, path, agent: meta(ctx) })
      const file = v.parse(fileSchema, res.result)
      return { contents: [{ uri, text: file.text }] }
    } catch (appError) {
      const disk = (await readDiskSkills(root, options.home)).find((skill) => skill.name === name)
      if (!disk?.files.includes(path)) throw new ResourceNotFoundError(uri, errorMessage(appError))
      return { contents: [{ uri, text: await readDiskSkillFile(disk, path) }] }
    }
  }

  async function readResource(uri: string, ctx?: ServerContext): Promise<ReadResourceResult> {
    if (uri === DESIGN_MEMORY_URI) {
      try {
        const res = await sendCommand(sendRPC, 'get_design_memory', { agent: meta(ctx) })
        const text = JSON.stringify(res.result ?? {}, null, 2)
        return { contents: [{ uri, mimeType: 'application/json', text }] }
      } catch (error) {
        throw new ResourceNotFoundError(
          uri,
          `Open a file in Tomadora to read its design memory (${errorMessage(error)}).`
        )
      }
    }
    if (uri === BRAND_URI) {
      try {
        const res = await sendCommand(sendRPC, 'work', {
          name: 'get_brand',
          args: {},
          approved: true,
          agent: meta(ctx)
        })
        const brand = isRecord(res.result) ? res.result.brand : null
        const text = typeof brand === 'string' && brand ? brand : 'The team has no brand guide yet.'
        return { contents: [{ uri, mimeType: 'text/markdown', text }] }
      } catch (error) {
        throw new ResourceNotFoundError(uri, `Tomadora did not answer (${errorMessage(error)}).`)
      }
    }
    const skill = parseSkillURI(uri)
    if (!skill) throw new ResourceNotFoundError(uri)
    return readSkillResource(uri, skill.name, skill.path, ctx)
  }

  /** The names a client last listed, to tell it when they change. */
  async function signature(): Promise<string> {
    const found = await listing()
    return JSON.stringify(
      found.skills.map((skill) => [skill.name, skill.description, skill.files, found.from])
    )
  }

  return { listing, listPrompts, getPrompt, listResources, readResource, signature }
}

/**
 * Advertises prompts and resources and answers them from `createSkillServer`. Must run before
 * the server connects; on a server already connected it registers nothing.
 */
export function registerSkillPrompts(mcpServer: McpServer, options: SkillServerOptions): void {
  const server = mcpServer.server
  try {
    server.registerCapabilities({
      prompts: { listChanged: true },
      resources: { listChanged: true }
    })
  } catch {
    return
  }
  const skills = createSkillServer(options)
  let listed: string | null = null
  let wasConnected = false
  const remember = async () => {
    listed = await skills.signature().catch(() => listed)
  }

  server.setRequestHandler('prompts/list', async (_request, ctx) => {
    const result = await skills.listPrompts(ctx)
    void remember()
    return result
  })
  server.setRequestHandler('prompts/get', (request, ctx) =>
    skills.getPrompt(request.params.name, request.params.arguments, ctx)
  )
  server.setRequestHandler('resources/list', async (_request, ctx) => {
    const result = await skills.listResources(ctx)
    void remember()
    return result
  })
  server.setRequestHandler('resources/templates/list', () => ({ resourceTemplates: [] }))
  server.setRequestHandler('resources/read', (request, ctx) =>
    skills.readResource(request.params.uri, ctx)
  )

  const announce = async (before: string) => {
    const after = await skills.signature().catch(() => before)
    if (after === before || listed !== before) return
    listed = after
    mcpServer.sendPromptListChanged()
    mcpServer.sendResourceListChanged()
  }

  // Announces a change to a client that listed once; stops when its connection closes.
  const timer = setInterval(() => {
    if (!mcpServer.isConnected()) {
      if (wasConnected) clearInterval(timer)
      return
    }
    wasConnected = true
    if (listed === null) return
    void announce(listed)
  }, options.pollMs ?? SKILLS_POLL_MS)
  timer.unref()
}
