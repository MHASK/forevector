/**
 * Review tests' fixtures: change sets built piece by piece, and a branch made through the memory
 * work store's own writes on a clock (a task, its branch, edits, rounds, a teammate's verdicts).
 */
import { MINUTE_MS } from '@open-pencil/std/timing'
import { expectDefined } from '@open-pencil/test-support/assert'

import type {
  ChangeSet,
  FrameChange,
  Piece,
  PropertyChange
} from '@/app/forevector/versions/engine/types'
import { branchesOf } from '@/app/forevector/versions/model'
import type { Branch } from '@/app/forevector/versions/types'
import { createMemoryWorkStore, DEVICE_SPACE_INFO } from '@/app/forevector/work/memory'
import { DEVICE_SPACE } from '@/app/forevector/work/model'

export function property(
  overrides: Partial<PropertyChange> & Pick<PropertyChange, 'key'>
): PropertyChange {
  const label = overrides.label ?? overrides.key
  const before = overrides.before === undefined ? 'old' : overrides.before
  const after = overrides.after === undefined ? 'new' : overrides.after
  return {
    group: 'fill',
    label,
    base: 1,
    main: 1,
    branch: 2,
    before,
    after,
    mainText: null,
    sentence: `${label} ${before ?? ''} → ${after ?? ''}`,
    mainChanged: false,
    conflict: false,
    nudge: false,
    ...overrides
  }
}

export function piece(overrides: Partial<Piece> & Pick<Piece, 'id' | 'name'>): Piece {
  return {
    kind: 'layer',
    status: 'modified',
    previousName: null,
    nodeType: 'RECTANGLE',
    path: [overrides.name],
    pathText: overrides.name,
    pageId: 'page-1',
    frameId: 'frame-1',
    parentId: 'frame-1',
    styleId: null,
    properties: [],
    churn: { add: 1, del: 1 },
    conflict: 'none',
    conflictKeys: [],
    deletedOn: null,
    isCause: true,
    nudge: false,
    effectIds: [],
    replay: {},
    ...overrides
  }
}

export function frame(overrides: Partial<FrameChange> & Pick<FrameChange, 'id'>): FrameChange {
  return {
    name: overrides.id,
    pageId: 'page-1',
    pageName: 'Page 1',
    status: 'modified',
    pieceIds: [],
    causeIds: [],
    affectedLayers: 0,
    churn: { add: 0, del: 0 },
    conflicts: 0,
    nudgeOnly: false,
    viewKey: `${overrides.id}:key`,
    ...overrides
  }
}

export function changeSet(parts: { pieces?: Piece[]; frames?: FrameChange[] }): ChangeSet {
  const pieces = parts.pieces ?? []
  const frames = parts.frames ?? []
  const churn = pieces.reduce(
    (sum, each) => ({ add: sum.add + each.churn.add, del: sum.del + each.churn.del }),
    { add: 0, del: 0 }
  )
  return {
    twoWay: true,
    pieces,
    frames,
    effects: [],
    totals: {
      churn,
      pieces: pieces.length,
      frames: frames.filter((each) => each.status !== 'affected').length,
      affectedFrames: frames.filter((each) => each.status === 'affected').length,
      conflicts: pieces.filter((each) => each.conflict !== 'none').length,
      nudges: pieces.filter((each) => each.nudge).length
    }
  }
}

/**
 * The Welcome frame on Page 1 after a branch: its fill changed, a badge added, a caption deleted,
 * and a nudge of under a pixel on the title.
 */
export function welcomeChanges(): ChangeSet {
  const fill = piece({
    id: 'card',
    name: 'Card',
    path: ['Page 1', 'Welcome', 'Card'],
    pathText: 'Welcome / Card',
    properties: [
      property({
        key: 'fills',
        label: 'Fill',
        before: 'Neutral/900',
        after: 'Sand/500',
        sentence: 'Fill Neutral/900 → Sand/500'
      })
    ]
  })
  const badge = piece({
    id: 'badge',
    name: 'Badge',
    status: 'added',
    parentId: 'card',
    path: ['Page 1', 'Welcome', 'Card', 'Badge'],
    pathText: 'Welcome / Card / Badge',
    churn: { add: 2, del: 0 },
    properties: [
      property({ key: 'width', label: 'Width', before: null, after: '24', base: undefined }),
      property({ key: 'fills', label: 'Fill', before: null, after: 'Sand/500', base: undefined })
    ]
  })
  const caption = piece({
    id: 'caption',
    name: 'Caption',
    status: 'deleted',
    path: ['Page 1', 'Welcome', 'Caption'],
    pathText: 'Welcome / Caption',
    churn: { add: 0, del: 1 },
    properties: [
      property({ key: 'text', label: 'Text', before: "'Hi'", after: null, branch: undefined })
    ]
  })
  const title = piece({
    id: 'title',
    name: 'Title',
    nudge: true,
    churn: { add: 1, del: 1 },
    properties: [property({ key: 'x', label: 'X', before: '10', after: '10.4', nudge: true })]
  })
  const welcome = frame({
    id: 'frame-1',
    name: 'Welcome',
    pieceIds: ['card', 'badge', 'caption', 'title'],
    causeIds: ['card', 'badge', 'caption', 'title'],
    churn: { add: 4, del: 3 }
  })
  return changeSet({ pieces: [fill, badge, caption, title], frames: [welcome] })
}

export const START = 1_700_000_000_000

export function clock(start = START) {
  let at = start
  return {
    now: () => at,
    advance(ms = MINUTE_MS) {
      at += ms
      return at
    }
  }
}

/** Ana's store on her laptop, a task and its branch on the Onboarding file. */
export async function branchWork() {
  const time = clock()
  const store = createMemoryWorkStore({
    actor: { user: 'ana', device: 'ana-laptop' },
    spaces: [DEVICE_SPACE_INFO],
    now: time.now
  })
  time.advance()
  const task = await store.createTask({
    space: DEVICE_SPACE,
    title: 'Make onboarding warm',
    target: { fileKey: 'file:/Users/ana/Onboarding.fig', label: 'Welcome' }
  })
  time.advance()
  const made = await store.createBranch({
    taskId: task.id,
    fileKey: 'file:/Users/ana/Onboarding.fig',
    docKey: `branch:${task.id}`,
    name: 'make-onboarding-warm',
    base: { key: 'base', device: 'ana-laptop', at: time.now() }
  })
  const bo = store.as({ user: 'bo', device: 'bo-laptop' })
  const branch = (): Branch => expectDefined(branchesOf(store.snapshot.value).get(made.id))
  return {
    store,
    bo,
    time,
    task,
    id: made.id,
    branch,
    async edit() {
      time.advance()
      await store.updateBranch(made.id, { edited: true, churn: { added: 4, removed: 3 } })
    },
    async round(note?: string) {
      time.advance()
      const n = (branch().rounds.at(-1)?.n ?? 0) + 1
      return store.requestReview(made.id, {
        head: { key: `round-${n}`, device: 'ana-laptop', at: time.now() },
        churn: { added: 4, removed: 3 },
        note
      })
    },
    async verdict(verdict: 'approve' | 'changes' | 'comment', note?: string) {
      time.advance()
      return bo.addReview(made.id, { verdict, note })
    }
  }
}
