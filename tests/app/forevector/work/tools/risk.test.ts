import { describe, expect, test } from 'bun:test'

import { BULK_STAGE_LIMIT, classifyWorkRisk } from '@/app/forevector/work/tools/risk'

describe('a work step that asks the person first', () => {
  test('archiving asks; restoring does not', () => {
    expect(classifyWorkRisk('archive_files', { file_ids: ['a', 'b'] })).toEqual({
      kind: 'archive',
      count: 2
    })
    expect(classifyWorkRisk('archive_files', { file_ids: ['a'], archived: false })).toBeNull()
  })

  test('moving files to another project always asks', () => {
    expect(classifyWorkRisk('move_files', { file_ids: ['a'], project_id: 'p' })?.kind).toBe(
      'move-project'
    )
  })

  test('moving the stage of more than ten files at once asks', () => {
    const ids = (count: number) => Array.from({ length: count }, (_, index) => `f${index}`)
    expect(classifyWorkRisk('set_file_stage', { file_ids: ids(BULK_STAGE_LIMIT) })).toBeNull()
    expect(classifyWorkRisk('set_file_stage', { file_ids: ids(BULK_STAGE_LIMIT + 1) })).toEqual({
      kind: 'bulk-stage',
      count: BULK_STAGE_LIMIT + 1
    })
  })

  test('assigning someone other than me asks, unless they are on the task already', () => {
    expect(classifyWorkRisk('create_task', { title: 'x', assignees: ['me'] })).toBeNull()
    expect(classifyWorkRisk('create_task', { title: 'x', assignees: ['me', 'bea'] })).toEqual({
      kind: 'assign-people',
      count: 1
    })
    expect(
      classifyWorkRisk('update_task', { task_id: 't', assignees: ['bea'] }, ['bea'])
    ).toBeNull()
    expect(classifyWorkRisk('update_task', { task_id: 't', title: 'y' })).toBeNull()
  })

  test('handing a task to an agent always asks', () => {
    expect(classifyWorkRisk('start_agent_task', { task_id: 't' })?.kind).toBe('start-agent')
  })

  test('closing without saving and saving to a path ask; the rest does not', () => {
    expect(classifyWorkRisk('close_document', { unsaved: 'discard' })?.kind).toBe('discard-changes')
    expect(classifyWorkRisk('close_document', { unsaved: 'keep' })).toBeNull()
    expect(classifyWorkRisk('save_document', { path: '/tmp/a.fig' })?.kind).toBe('save-to-path')
    expect(classifyWorkRisk('save_document', {})).toBeNull()
    expect(classifyWorkRisk('list_files', {})).toBeNull()
    expect(classifyWorkRisk('create_file', { name: 'x' })).toBeNull()
  })
})
