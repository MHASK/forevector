import { describe, expect, test } from 'bun:test'

import {
  freeGitFolder,
  gitBinding,
  gitDocumentIdOf,
  gitFileName,
  gitFolderName,
  isGitBinding
} from '@/app/forevector/git/binding'
import { createCheckpointClock, parseCheckpointMinutes } from '@/app/forevector/git/checkpoints'
import { commitMessage, distinctCoAuthors } from '@/app/forevector/git/message'
import {
  createOutsideChanges,
  outsideChangeAction,
  type OutsideChangeTab
} from '@/app/forevector/git/outside'
import { branchRefName, isTomadoraRef, refSlug } from '@/app/forevector/git/refs'
import { gitFolderOfKey } from '@/app/forevector/git/versions'

const MINUTE = 60_000

/** Lets promise callbacks and a zero timeout run. */
function tick(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0)
  })
}

describe('git folder binding', () => {
  test('a git folder is a stored document of its own provider', () => {
    const binding = gitBinding('/repo/designs/Checkout.tomadora', '/repo')
    expect(binding).toEqual({
      providerId: 'git-folder',
      containerId: '/repo',
      documentId: '/repo/designs/Checkout.tomadora'
    })
    expect(isGitBinding(binding)).toBe(true)
    expect(isGitBinding({ providerId: 's3-compatible' })).toBe(false)
    expect(isGitBinding(null)).toBe(false)
    expect(gitDocumentIdOf(binding)).toBe('/repo/designs/Checkout.tomadora')
    expect(gitDocumentIdOf({ providerId: 'git-folder' })).toBeNull()
    expect(gitDocumentIdOf({ providerId: 's3-compatible' })).toBeNull()
  })

  test('folder names are safe on every system and never hidden', () => {
    expect(gitFolderName('Checkout')).toBe('Checkout.tomadora')
    expect(gitFolderName('a/b:c*?')).toBe('a-b-c--.tomadora')
    expect(gitFolderName('.secret')).toBe('secret.tomadora')
    expect(gitFolderName('Draft. ')).toBe('Draft.tomadora')
    expect(gitFolderName('   ')).toBe('Untitled.tomadora')
    expect(gitFileName('/repo/designs/Checkout.tomadora/')).toBe('Checkout')
  })

  test('a taken folder name gets a number', async () => {
    const taken = new Set(['/repo/Checkout.tomadora', '/repo/Checkout 2.tomadora'])
    const dir = await freeGitFolder('/repo/', 'Checkout', (path) =>
      Promise.resolve(taken.has(path))
    )
    expect(dir).toBe('/repo/Checkout 3.tomadora')
  })

  test('a versions file key names its git folder', () => {
    const key = `storage:${JSON.stringify(['git-folder', '/repo/Checkout.tomadora'])}`
    expect(gitFolderOfKey(key)).toBe('/repo/Checkout.tomadora')
    expect(gitFolderOfKey(`storage:${JSON.stringify(['s3-compatible', 'abc'])}`)).toBeNull()
    expect(gitFolderOfKey('file:/repo/Checkout.fig')).toBeNull()
    expect(gitFolderOfKey('storage:not json')).toBeNull()
  })
})

describe('checkpoint clock', () => {
  test('counts distinct minutes of editing, not saves', () => {
    const clock = createCheckpointClock(() => 3)
    const start = 1_000 * MINUTE
    expect(clock.note(start)).toBe(false)
    expect(clock.note(start + 10_000)).toBe(false)
    expect(clock.note(start + 20_000)).toBe(false)
    expect(clock.activeMinutes()).toBe(1)
    expect(clock.note(start + MINUTE)).toBe(false)
    // An hour away from the file adds nothing; the third minute of editing is due.
    expect(clock.note(start + 61 * MINUTE)).toBe(true)
    clock.reset()
    expect(clock.activeMinutes()).toBe(0)
    expect(clock.note(start + 62 * MINUTE)).toBe(false)
  })

  test('reads the setting at each edit, and 0 turns checkpoints off', () => {
    let every = 0
    const clock = createCheckpointClock(() => every)
    for (let minute = 0; minute < 40; minute++) expect(clock.note(minute * MINUTE)).toBe(false)
    every = 30
    expect(clock.note(40 * MINUTE)).toBe(true)
  })

  test('the setting takes whole minutes from 0 to 480', () => {
    expect(parseCheckpointMinutes(' 30 ')).toBe(30)
    expect(parseCheckpointMinutes('0')).toBe(0)
    expect(parseCheckpointMinutes('480')).toBe(480)
    expect(parseCheckpointMinutes('481')).toBeNull()
    expect(parseCheckpointMinutes('-1')).toBeNull()
    expect(parseCheckpointMinutes('2.5')).toBeNull()
    expect(parseCheckpointMinutes('soon')).toBeNull()
  })
})

describe('outside changes', () => {
  const tab = (over: Partial<OutsideChangeTab> = {}): OutsideChangeTab => ({
    unsaved: false,
    inRoom: false,
    saving: false,
    ...over
  })

  test('reloads a tab with nothing unsaved, else asks', () => {
    expect(outsideChangeAction(tab())).toBe('reload')
    expect(outsideChangeAction(tab({ unsaved: true }))).toBe('prompt')
    expect(outsideChangeAction(tab({ inRoom: true }))).toBe('prompt')
    expect(outsideChangeAction(tab({ saving: true }))).toBe('wait')
  })

  test('a clean tab reloads at once and shows no prompt', async () => {
    let reloads = 0
    const changes = createOutsideChanges({
      tab: () => tab(),
      reload: () => {
        reloads++
        return Promise.resolve()
      },
      saved: () => Promise.resolve()
    })
    changes.changed()
    await Promise.resolve()
    await Promise.resolve()
    expect(reloads).toBe(1)
    expect(changes.pending.value).toBe(false)
  })

  test('a tab with unsaved edits keeps them and says the file changed on disk', async () => {
    let reloads = 0
    const changes = createOutsideChanges({
      tab: () => tab({ unsaved: true }),
      reload: () => {
        reloads++
        return Promise.resolve()
      },
      saved: () => Promise.resolve()
    })
    changes.changed()
    expect(changes.pending.value).toBe(true)
    expect(reloads).toBe(0)
    await changes.reload()
    expect(reloads).toBe(1)
    expect(changes.pending.value).toBe(false)
  })

  test('a change seen mid-save asks once the save is done', async () => {
    let finish: () => void = () => undefined
    const saved = new Promise<void>((resolve) => {
      finish = resolve
    })
    const changes = createOutsideChanges({
      tab: () => tab({ saving: true }),
      reload: () => Promise.resolve(),
      saved: () => saved
    })
    changes.changed()
    expect(changes.pending.value).toBe(false)
    finish()
    await saved
    await tick()
    expect(changes.pending.value).toBe(true)
    changes.dismiss()
    expect(changes.pending.value).toBe(false)
  })

  test('a failed reload leaves the prompt up', async () => {
    const changes = createOutsideChanges({
      tab: () => tab(),
      reload: () => Promise.reject(new Error('gone')),
      saved: () => Promise.resolve()
    })
    changes.changed()
    await tick()
    expect(changes.pending.value).toBe(true)
  })
})

describe('commit message', () => {
  test('subject, body, then co-authors and the version trailer', () => {
    const message = commitMessage({
      subject: 'Checkout v2\n  (final)',
      body: 'Tighter cards.\n\nNew price row.',
      author: { name: 'Mo', email: 'mo@example.com' },
      coAuthors: [
        { name: 'Maya', email: 'maya@example.com' },
        { name: 'Claude Code · Mo' },
        { name: 'mo', email: 'MO@example.com' },
        { name: 'Maya', email: 'maya@example.com' },
        { name: '  ' }
      ],
      version: 'Checkout v2'
    })
    expect(message).toBe(
      [
        'Checkout v2 (final)',
        '',
        'Tighter cards.',
        '',
        'New price row.',
        '',
        'Co-authored-by: Maya <maya@example.com>',
        'Co-authored-by: Claude Code · Mo',
        'Tomadora-Version: Checkout v2',
        ''
      ].join('\n')
    )
  })

  test('a bare subject is one line; an empty one says Update', () => {
    expect(commitMessage({ subject: 'Checkpoint: Checkout' })).toBe('Checkpoint: Checkout\n')
    expect(commitMessage({ subject: ' \n ' })).toBe('Update\n')
    expect(commitMessage({ subject: 'x'.repeat(300) }).length).toBe(201)
  })

  test('co-authors are matched by email when both have one, else by name', () => {
    const byName = distinctCoAuthors([
      { name: 'Maya' },
      { name: 'MAYA' },
      { name: 'Maya', email: 'a@x' }
    ])
    expect(byName).toEqual([{ name: 'Maya' }])
    const byEmail = distinctCoAuthors(
      [
        { name: 'Maya', email: 'a@x' },
        { name: 'Maya', email: 'b@x' },
        { name: 'Maya R', email: 'A@X' }
      ],
      { name: 'Mo' }
    )
    expect(byEmail.map((entry) => entry.email)).toEqual(['a@x', 'b@x'])
  })
})

describe('branch refs', () => {
  test('a person’s and an agent’s task branches', () => {
    expect(branchRefName({ id: 'b_7Kx2', name: 'Dark onboarding' })).toBe(
      'refs/heads/tomadora/dark-onboarding-b-7kx2'
    )
    expect(branchRefName({ id: 'b1', name: 'Align cards', agent: 'Claude Code' })).toBe(
      'refs/heads/agents/claude-code/align-cards-b1'
    )
    expect(refSlug('Ünïcödé — names!')).toBe('unicode-names')
    expect(refSlug('…')).toBe('branch')
  })

  test('only Tomadora’s own refs are written without a checkout', () => {
    expect(isTomadoraRef(branchRefName({ id: 'b1', name: 'x' }))).toBe(true)
    expect(isTomadoraRef(branchRefName({ id: 'b1', name: 'x', agent: 'codex' }))).toBe(true)
    expect(isTomadoraRef('refs/heads/main')).toBe(false)
    expect(isTomadoraRef('refs/heads/tomadora/../main')).toBe(false)
  })
})
