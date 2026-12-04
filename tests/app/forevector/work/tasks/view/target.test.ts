import { describe, expect, test } from 'bun:test'

import { CLOUD_STORAGE_PROVIDER_ID } from '@/app/cloud/integration'
import { DEVICE_SPACE, projectSpaceId } from '@/app/forevector/work/model'
import {
  targetChips,
  targetOf,
  taskSpaceOf,
  withoutLevel,
  type TargetDraft,
  type TaskFileSource
} from '@/app/forevector/work/tasks/view/target'
import type { Space, WorkSnapshot } from '@/app/forevector/work/types'
import type { StorageLocation } from '@/app/integrations/storage/types'

const FRAME: TargetDraft = {
  fileKey: 'file:/brand.fig',
  fileLabel: 'Brand',
  pageId: '0:1',
  pageLabel: 'Cover',
  nodeId: '1:2',
  nodeLabel: 'Hero'
}

describe('task targets', () => {
  test('chips name the file, page and frame, file first', () => {
    expect(targetChips(FRAME)).toEqual([
      { level: 'file', label: 'Brand' },
      { level: 'page', label: 'Cover' },
      { level: 'node', label: 'Hero' }
    ])
    expect(targetChips(null)).toEqual([])
  })

  test('taking a level off takes the levels inside it too', () => {
    expect(withoutLevel(FRAME, 'node')).toEqual({
      fileKey: 'file:/brand.fig',
      fileLabel: 'Brand',
      pageId: '0:1',
      pageLabel: 'Cover'
    })
    expect(withoutLevel(FRAME, 'page')).toEqual({ fileKey: 'file:/brand.fig', fileLabel: 'Brand' })
    expect(withoutLevel(FRAME, 'file')).toBeNull()
  })

  test('the target keeps the innermost name as its label', () => {
    expect(targetOf(FRAME)).toEqual({
      fileKey: 'file:/brand.fig',
      pageId: '0:1',
      nodeId: '1:2',
      label: 'Hero'
    })
    expect(targetOf(withoutLevel(FRAME, 'page'))).toEqual({
      fileKey: 'file:/brand.fig',
      label: 'Brand'
    })
    expect(targetOf(null)).toBeNull()
  })
})

describe('task space', () => {
  const project: Space = {
    id: projectSpaceId('server', 'brand'),
    kind: 'project',
    serverId: 'server',
    projectId: 'brand',
    key: 'BRD'
  }
  function snapshot(spaces: Space[]): WorkSnapshot {
    return {
      spaces: new Map(spaces.map((space) => [space.id, space])),
      files: new Map(),
      tasks: new Map()
    }
  }
  function source(binding: StorageLocation | null): TaskFileSource {
    return {
      getStorageBinding: () => (binding ? { ...binding, documentId: 'doc-1' } : null),
      getDocumentFilePath: () => '/brand.fig',
      getSourceIdentity: () => ({ handle: null, path: '/brand.fig' }),
      getRecoveryId: () => 'r1'
    }
  }

  test('a file outside a project lives on this device', () => {
    expect(taskSpaceOf(source(null), snapshot([project]))).toBe(DEVICE_SPACE)
  })

  test("a project's file lives in its space once this copy holds it", () => {
    const binding = {
      providerId: CLOUD_STORAGE_PROVIDER_ID,
      profileId: 'server',
      containerId: 'brand'
    }
    expect(taskSpaceOf(source(binding), snapshot([project]))).toBe(project.id)
    expect(taskSpaceOf(source(binding), snapshot([]))).toBe(DEVICE_SPACE)
  })
})
