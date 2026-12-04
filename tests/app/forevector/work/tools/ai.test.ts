import { describe, expect, test } from 'bun:test'

import { createMemoryWorkStore, DEVICE_SPACE_INFO } from '@/app/forevector/work/memory'
import { createWorkAITools } from '@/app/forevector/work/tools/ai'
import type { WorkHost } from '@/app/forevector/work/tools/host'

const store = createMemoryWorkStore({
  actor: { user: 'ada', device: 'ada-laptop' },
  spaces: [DEVICE_SPACE_INFO]
})
const host = {} as WorkHost
const approve = async () => false

describe('the work tools the built-in chats get', () => {
  test('Home’s chat gets no task tools; a run’s chat keeps those its runs use', () => {
    const home = Object.keys(createWorkAITools({ store: () => store, host, approve }))
    expect(home).toEqual([
      'list_files',
      'get_file',
      'open_file',
      'create_file',
      'archive_files',
      'move_files',
      'get_brand'
    ])
    const run = Object.keys(createWorkAITools({ store: () => store, host, approve, tasks: true }))
    expect(run).toEqual([
      ...home,
      'set_file_stage',
      'list_tasks',
      'get_task',
      'create_task',
      'update_task',
      'start_agent_task',
      'split_task'
    ])
  })
})
