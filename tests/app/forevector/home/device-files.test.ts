import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { GIT_STORAGE_PROVIDER_ID, gitBinding } from '@/app/forevector/git/binding'
import {
  deviceFileName,
  duplicateDeviceFile,
  duplicateGitFile,
  plainFileName,
  renameDeviceFile,
  renameGitFile
} from '@/app/forevector/home/device-files'
import { createMemoryWorkStore } from '@/app/forevector/work/memory'
import { DEVICE_SPACE } from '@/app/forevector/work/model'
import type { WorkStore } from '@/app/forevector/work/types'
import { setWorkStore } from '@/app/forevector/work/use'
import { storageKey } from '@/app/home/files/sources'
import { recentDocuments } from '@/app/recent-files'

import { clearTauriMocks, mockTauriIPC } from '#tests/helpers/tauri/mocks'

interface Call {
  cmd: string
  args: unknown
}

let calls: Call[]
let work: WorkStore

/** Archives `key` and gives it a task, so a rename can be seen to keep both. */
async function withWork(key: string) {
  await work.setArchived([{ key, space: DEVICE_SPACE }], true)
  return work.createTask({
    space: DEVICE_SPACE,
    title: 'Hero',
    target: { fileKey: key, pageId: '0:1', label: 'Cover' }
  })
}

/** Whether `key` holds the archive mark and the task now. */
function workAt(key: string, taskId: string) {
  const { files, tasks } = work.snapshot.value
  return {
    archived: Boolean(files.get(key)?.archived),
    task: tasks.get(taskId)?.target?.fileKey === key
  }
}

/** The desktop app: `taken` names refused, every other call answered by `answer`. */
async function desktop(taken: readonly string[], answer: (call: Call) => unknown = () => null) {
  await mockTauriIPC((cmd, args) => {
    calls.push({ cmd, args })
    const name = (args as { name?: string } | null)?.name
    if ((cmd === 'allow_sibling' || cmd === 'git_place') && name && taken.includes(name))
      return Promise.reject(
        new Error(cmd === 'git_place' ? `"${name}" is taken: choose another name.` : 'taken')
      )
    if (cmd === 'allow_sibling') return `/work/${name}.fig`
    if (cmd === 'plugin:fs|read_file') return [1, 2, 3]
    return answer({ cmd, args })
  })
}

const commands = () => calls.map((call) => call.cmd)

beforeEach(() => {
  calls = []
  work = createMemoryWorkStore()
  setWorkStore(work)
  recentDocuments.value = [
    {
      id: 'local:/work/Other.fig',
      kind: 'local',
      path: '/work/Other.fig',
      name: 'Other.fig',
      updatedAt: ''
    },
    {
      id: 'local:/work/Checkout.fig',
      kind: 'local',
      path: '/work/Checkout.fig',
      name: 'Checkout.fig',
      updatedAt: ''
    }
  ]
})

afterEach(async () => {
  recentDocuments.value = []
  await clearTauriMocks()
})

describe('a file’s name on this device', () => {
  test('is its file name without the extension', () => {
    expect(deviceFileName('/work/Checkout.fig')).toBe('Checkout')
    expect(deviceFileName('/work/notes')).toBe('notes')
  })

  test('keeps to what every desktop system takes', () => {
    expect(plainFileName('Pay/Ship: v2?')).toBe('Pay-Ship- v2-')
    expect(plainFileName('.hidden.')).toBe('hidden')
    expect(plainFileName('  ')).toBe('Untitled')
  })
})

describe('renaming a file on this device', () => {
  test('moves it beside itself, keeping its work and its place in Recents', async () => {
    await desktop([])
    const task = await withWork('file:/work/Checkout.fig')
    expect(await renameDeviceFile('/work/Checkout.fig', 'Pay')).toBe('/work/Pay.fig')
    expect(workAt('file:/work/Pay.fig', task.id)).toEqual({ archived: true, task: true })
    expect(work.snapshot.value.files.has('file:/work/Checkout.fig')).toBe(false)
    expect(calls[0]).toEqual({
      cmd: 'allow_sibling',
      args: { path: '/work/Checkout.fig', name: 'Pay' }
    })
    expect(commands()).toContain('plugin:fs|rename')
    expect(recentDocuments.value.map((document) => document.id)).toEqual([
      'local:/work/Other.fig',
      'local:/work/Pay.fig'
    ])
    expect(recentDocuments.value[1]).toMatchObject({ path: '/work/Pay.fig', name: 'Pay.fig' })
  })

  test('does nothing for the same name, and says when another file has the new one', async () => {
    await desktop(['Other'])
    expect(await renameDeviceFile('/work/Checkout.fig', 'Checkout')).toBeNull()
    expect(calls).toEqual([])
    await expect(renameDeviceFile('/work/Checkout.fig', 'Other')).rejects.toThrow('Other')
    expect(commands()).not.toContain('plugin:fs|rename')
  })
})

describe('duplicating a file on this device', () => {
  test('writes a copy beside it, numbered while the name is taken, and lists it', async () => {
    await desktop(['Checkout copy'])
    expect(await duplicateDeviceFile('/work/Checkout.fig', 'Checkout copy', 'design')).toBe(
      '/work/Checkout copy (1).fig'
    )
    expect(commands()).toEqual([
      'allow_sibling',
      'allow_sibling',
      'plugin:fs|read_file',
      'plugin:fs|write_file'
    ])
    expect(recentDocuments.value[0]).toMatchObject({ path: '/work/Checkout copy (1).fig' })
  })
})

describe('a file in a git folder', () => {
  const binding = gitBinding('/repo/designs/Checkout.tomadora', '/repo')
  const placed = (dir: string) => ({ dir, commit: { oid: 'abc', summary: '', skipped: false } })

  beforeEach(() => {
    recentDocuments.value = [
      {
        id: `storage:${GIT_STORAGE_PROVIDER_ID}:${binding.documentId}`,
        kind: 'storage',
        providerId: GIT_STORAGE_PROVIDER_ID,
        containerId: '/repo',
        documentId: binding.documentId,
        name: 'Checkout',
        updatedAt: ''
      }
    ]
  })

  test('renames as a commit that moves its folder; its work and Recents follow', async () => {
    await desktop([], ({ cmd }) =>
      cmd === 'git_place' ? placed('/repo/designs/Pay.tomadora') : null
    )
    const task = await withWork(storageKey(GIT_STORAGE_PROVIDER_ID, binding.documentId))
    const next = await renameGitFile(binding, 'Pay')
    expect(next?.documentId).toBe('/repo/designs/Pay.tomadora')
    const key = storageKey(GIT_STORAGE_PROVIDER_ID, '/repo/designs/Pay.tomadora')
    expect(workAt(key, task.id)).toEqual({ archived: true, task: true })
    expect(calls[0]).toMatchObject({
      cmd: 'git_place',
      args: {
        dir: binding.documentId,
        name: 'Pay',
        keep: false,
        message: 'Rename Checkout to Pay\n'
      }
    })
    expect(recentDocuments.value).toHaveLength(1)
    expect(recentDocuments.value[0]).toMatchObject({
      documentId: '/repo/designs/Pay.tomadora',
      name: 'Pay'
    })
  })

  test('copies its folder beside it as one commit, numbered while taken', async () => {
    await desktop(['Checkout copy'], ({ cmd, args }) =>
      cmd === 'git_place'
        ? placed(`/repo/designs/${(args as { name: string }).name}.tomadora`)
        : null
    )
    const copy = await duplicateGitFile(binding, 'Checkout copy', 'design')
    expect(copy.documentId).toBe('/repo/designs/Checkout copy (1).tomadora')
    expect(calls.at(-1)).toMatchObject({
      args: { keep: true, message: 'Add Checkout copy (1)\n' }
    })
    expect(recentDocuments.value[0]).toMatchObject({ name: 'Checkout copy (1)' })
  })
})
