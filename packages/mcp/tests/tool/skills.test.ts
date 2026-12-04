import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport, McpServer } from '@modelcontextprotocol/server'

import type { RPCSender } from '#mcp/tool/rpc'
import { readDiskSkillFile, readDiskSkills, readSkillFrontmatter } from '#mcp/tool/skills/disk'
import {
  BRAND_URI,
  DESIGN_MEMORY_URI,
  parseSkillURI,
  registerSkillPrompts,
  skillURI
} from '#mcp/tool/skills/prompts'

let home: string
let root: string

async function write(path: string, text: string) {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, text)
}

beforeEach(async () => {
  const base = await mkdtemp(join(tmpdir(), 'fv-skills-'))
  home = join(base, 'home')
  root = join(base, 'project')
  await write(
    join(home, '.codex/skills/grid/SKILL.md'),
    '---\nname: grid\ndescription: "Lay out on an 8 px grid: always."\n---\n\nUse 8 px steps.\n'
  )
  await write(join(home, '.codex/skills/grid/reference/steps.md'), '8, 16, 24')
  await write(
    join(home, '.cursor/skills/tone/SKILL.md'),
    '---\nname: tone\ndescription: >\n  Write in the\n  team voice.\nuser-invocable: false\n---\nPlain words.\n'
  )
  await write(join(home, '.vscode/skills/other/SKILL.md'), '---\ndescription: Not read\n---\n')
  await write(
    join(root, '.claude/skills/grid/SKILL.md'),
    '---\ndescription: The project grid\n---\nUse 4 px steps.\n'
  )
  await write(join(base, 'secret.txt'), 'outside')
  await symlink(join(base, 'secret.txt'), join(home, '.codex/skills/grid/leak.md'))
})

afterEach(async () => {
  await rm(join(home, '..'), { recursive: true, force: true })
})

/** A server over an app that answers with `answers` by command, or fails when it has none. */
async function connect(answers: Record<string, unknown>) {
  const sent: Record<string, unknown>[] = []
  const sendRPC: RPCSender = (body) => {
    sent.push(body)
    const answer = answers[String(body.command)]
    return Promise.resolve(answer ?? { ok: false, error: 'No document is open in Tomadora.' })
  }
  const server = new McpServer({ name: 'tomadora', version: '0' })
  registerSkillPrompts(server, { sendRPC, root, agent: () => ({ session: 's1' }), home })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'test', version: '0' })
  await client.connect(clientTransport)
  return { client, server, sent }
}

describe('skills from disk', () => {
  test('reads every agent folder, the project first, and no other folder', async () => {
    const skills = await readDiskSkills(root, home)
    expect(skills.map((skill) => [skill.name, skill.location])).toEqual([
      ['grid', '.claude/skills/grid'],
      ['tone', '~/.cursor/skills/tone']
    ])
    expect(skills[1]?.description).toBe('Write in the team voice.')
    expect(skills[1]?.userInvocable).toBe(false)
    const personal = await readDiskSkills(null, home)
    expect(personal.map((skill) => skill.location)).toEqual([
      '~/.codex/skills/grid',
      '~/.cursor/skills/tone'
    ])
    expect(personal[0]?.files).toEqual(['reference/steps.md'])
  })

  test('reads listed files only, and none a symlink takes out of the skill', async () => {
    const grid = (await readDiskSkills(null, home)).at(0)
    if (!grid) throw new Error('no grid')
    expect(await readDiskSkillFile(grid, 'reference/steps.md')).toBe('8, 16, 24')
    await expect(readDiskSkillFile(grid, 'leak.md')).rejects.toThrow('not in skill')
    await expect(readDiskSkillFile(grid, '../../../secret.txt')).rejects.toThrow('not in skill')
  })

  test('reads quoted and folded frontmatter', () => {
    expect(
      readSkillFrontmatter("---\nname: 'it''s'\ndescription: \"a: b\"\n---\nx")?.fields
    ).toEqual({
      name: "it's",
      description: 'a: b'
    })
    expect(readSkillFrontmatter('no frontmatter')).toBeNull()
  })
})

describe('skill resource URIs', () => {
  test('round-trip names and nested paths', () => {
    const uri = skillURI('grid', 'reference/a b.md')
    expect(uri).toBe('tomadora://skills/grid/reference/a%20b.md')
    expect(parseSkillURI(uri)).toEqual({ name: 'grid', path: 'reference/a b.md' })
    expect(parseSkillURI(skillURI('grid'))).toEqual({ name: 'grid', path: 'SKILL.md' })
    expect(parseSkillURI('tomadora://skills/grid')).toBeNull()
    expect(parseSkillURI('tomadora://brand')).toBeNull()
  })
})

describe('skills as MCP prompts and resources', () => {
  const appSkills = {
    get_skills: {
      ok: true,
      result: {
        skills: [
          {
            name: 'landing-page',
            description: 'Design a landing page.',
            source: 'tomadora',
            files: [],
            userInvocable: true
          },
          {
            name: 'brand-voice',
            description: 'The team voice.',
            source: 'team',
            files: ['words.md'],
            userInvocable: true
          },
          {
            name: 'quiet',
            description: 'Model only.',
            source: 'agents',
            files: [],
            userInvocable: false
          }
        ]
      }
    },
    get_skill: {
      ok: true,
      result: {
        name: 'brand-voice',
        description: 'The team voice.',
        source: 'team',
        files: ['words.md'],
        userInvocable: true,
        instructions: 'Say it plainly.'
      }
    },
    get_skill_file: {
      ok: true,
      result: { name: 'brand-voice', path: 'words.md', text: 'Avoid jargon.' }
    },
    get_design_memory: { ok: true, result: { rules: [{ id: 'r1', rule: 'Use 8 px radius' }] } },
    work: { ok: true, result: { brand: '# Brand\nBlue.' } }
  }

  test('the server advertises prompts and resources', async () => {
    const { client } = await connect(appSkills)
    expect(client.getServerCapabilities()?.prompts).toEqual({ listChanged: true })
    expect(client.getServerCapabilities()?.resources).toEqual({ listChanged: true })
  })

  test('one prompt per skill the app has on that a person may run', async () => {
    const { client, sent } = await connect(appSkills)
    const { prompts } = await client.listPrompts()
    expect(prompts.map((prompt) => prompt.name)).toEqual(['landing-page', 'brand-voice'])
    expect(prompts[0]?.description).toBe('Design a landing page.')
    expect(sent[0]).toEqual({ command: 'get_skills', args: { agent: { session: 's1' } } })

    const prompt = await client.getPrompt({
      name: 'brand-voice',
      arguments: { request: 'hero copy' }
    })
    const content = prompt.messages.at(0)?.content
    const text = content?.type === 'text' ? content.text : ''
    expect(text).toContain('Request: hero copy')
    expect(text).toContain('Say it plainly.')
    expect(text).toContain('tomadora://skills/brand-voice/words.md')
  })

  test('resources: each skill, its files, the design memory and the brand', async () => {
    const { client } = await connect(appSkills)
    const { resources } = await client.listResources()
    expect(resources.map((resource) => resource.uri)).toEqual([
      DESIGN_MEMORY_URI,
      BRAND_URI,
      'tomadora://skills/landing-page/SKILL.md',
      'tomadora://skills/brand-voice/SKILL.md',
      'tomadora://skills/brand-voice/words.md',
      'tomadora://skills/quiet/SKILL.md'
    ])
    const read = async (uri: string) => {
      const result = await client.readResource({ uri })
      const first = result.contents.at(0)
      return first && 'text' in first ? first.text : ''
    }
    expect(await read('tomadora://skills/brand-voice/words.md')).toBe('Avoid jargon.')
    expect(await read('tomadora://skills/brand-voice/SKILL.md')).toContain(
      'description: "The team voice."'
    )
    expect(JSON.parse(await read(DESIGN_MEMORY_URI))).toEqual(appSkills.get_design_memory.result)
    expect(await read(BRAND_URI)).toBe('# Brand\nBlue.')
  })

  test('without the app, the skills folders on disk, and the prompt says so', async () => {
    const { client } = await connect({})
    const { prompts } = await client.listPrompts()
    expect(prompts.map((prompt) => prompt.name)).toEqual(['grid'])
    expect(prompts[0]?.description).toContain('Read from disk')
    const prompt = await client.getPrompt({ name: 'grid' })
    const content = prompt.messages.at(0)?.content
    expect(content?.type === 'text' ? content.text : '').toContain('Use 4 px steps.')
    await expect(client.readResource({ uri: DESIGN_MEMORY_URI })).rejects.toThrow('Open a file')
    await expect(client.getPrompt({ name: 'missing' })).rejects.toThrow('No skill named "missing"')
  })
})
