import { describe, expect, test } from 'bun:test'

import * as Y from 'yjs'

import { builtinSkills } from '@/app/ai/skills/sources/builtin'
import {
  readTeamSkillRecords,
  removeTeamSkill,
  TEAM_SKILL_MAX_BYTES,
  teamSkillRecord,
  teamSkillsFromRecords,
  teamSkillsRoot,
  writeTeamSkill
} from '@/app/forevector/skills/team-doc'

import { skillFixture } from '#tests/helpers/chat/skills'

const stamp = { by: 'ada', at: 1 }

function skillWith(files: Record<string, string>) {
  return skillFixture({
    name: 'brand-voice',
    description: 'Write in the brand’s voice.',
    instructions: 'Say it plainly.',
    userInvocable: true,
    modelInvocable: false,
    files: Object.keys(files),
    readFile: (path: string) => Promise.resolve(Object.hasOwn(files, path) ? files[path] : '')
  })
}

describe('team skills in a project space', () => {
  test('travel to another peer and read back as the same skill', async () => {
    const drafted = await teamSkillRecord(skillWith({ 'words.md': 'Avoid jargon.' }), stamp)
    if (!drafted.ok) throw new Error('not drafted')
    const mine = new Y.Doc()
    writeTeamSkill(mine, drafted.record)
    const theirs = new Y.Doc()
    Y.applyUpdate(theirs, Y.encodeStateAsUpdate(mine))

    const { skills, problems } = teamSkillsFromRecords(readTeamSkillRecords(theirs), 'Team')
    expect(problems).toEqual([])
    expect(skills).toHaveLength(1)
    const [skill] = skills
    expect(skill).toMatchObject({
      name: 'brand-voice',
      source: 'team',
      description: 'Write in the brand’s voice.',
      modelInvocable: false,
      userInvocable: true,
      files: ['words.md'],
      location: 'Team/brand-voice'
    })
    expect(await skill?.readFile('words.md')).toBe('Avoid jargon.')
    await expect(skill?.readFile('other.md') ?? Promise.resolve()).rejects.toThrow('not in skill')

    removeTeamSkill(mine, 'brand-voice')
    expect(readTeamSkillRecords(mine)).toEqual([])
  })

  test('leave out files that do not fit, and refuse a skill that cannot', async () => {
    const big = 'x'.repeat(TEAM_SKILL_MAX_BYTES)
    const drafted = await teamSkillRecord(skillWith({ 'small.md': 'ok', 'big.md': big }), stamp)
    if (!drafted.ok) throw new Error('not drafted')
    expect(Object.keys(drafted.record.files)).toEqual(['small.md'])
    expect(drafted.skipped).toEqual(['big.md'])
    const huge = skillFixture({ instructions: big })
    expect(await teamSkillRecord(huge, stamp)).toEqual({ ok: false, reason: 'too-large' })
  })

  test('read a record another build wrote wrongly as absent', () => {
    const doc = new Y.Doc()
    teamSkillsRoot(doc).set('broken', { name: 'broken' })
    teamSkillsRoot(doc).set('renamed', { name: 'other', skillFile: '', files: {}, by: '', at: 0 })
    expect(readTeamSkillRecords(doc)).toEqual([])
  })
})

describe('built-in design skills', () => {
  test('all parse, in their own source, and are offered in /', () => {
    const { skills, problems } = builtinSkills()
    expect(problems).toEqual([])
    expect(skills.map((skill) => skill.name).toSorted()).toEqual([
      'accessibility-pass',
      'brand-pass',
      'design-system-tidy',
      'landing-page',
      'mobile-screen',
      'reviews'
    ])
    for (const skill of skills) {
      expect(skill.source).toBe('tomadora')
      expect(skill.userInvocable).toBe(true)
      expect(skill.instructions.length).toBeGreaterThan(200)
      expect(skill.instructions).not.toMatch(/figma|anthropic|openpencil|open pencil/i)
    }
  })
})
