import { describe, expect, test } from 'bun:test'

import { closeReview, openReview, reviewTarget } from '@/app/forevector/versions/review/open'
import {
  fitView,
  imageBox,
  layerAt,
  toScreen,
  zoomAt
} from '@/app/forevector/versions/review/stage'
import {
  commentNav,
  outdatedUpdates,
  pinPoint,
  regionAnchor,
  threadOrder
} from '@/app/forevector/versions/review/threads'

import { branchWork, piece, welcomeChanges } from './fixtures'

const BOX = { x: 10, y: 20, width: 30, height: 40 }

describe('comments', () => {
  test('pin to a layer’s box and read in the change set’s order', async () => {
    const work = await branchWork()
    await work.round()
    const anchor = regionAnchor(piece({ id: 'card', name: 'Card' }), 'frame-1', BOX)
    expect(anchor).toEqual({ pieceId: 'card', frameId: 'frame-1', region: BOX })
    expect(pinPoint(anchor)).toEqual({ x: 40, y: 20 })
    expect(regionAnchor(null, 'frame-1', BOX).pieceId).toBe('frame-1')
    const title = await work.bo.addThread(work.id, {
      anchor: regionAnchor(piece({ id: 'title', name: 'Title' }), 'frame-1', BOX),
      body: 'Nudge?'
    })
    const card = await work.bo.addThread(work.id, { anchor, body: 'Too warm' })
    const ordered = threadOrder(work.branch().threads, welcomeChanges())
    expect(ordered.map((thread) => thread.id)).toEqual([card.id, title.id])
    expect(commentNav(ordered, null)).toMatchObject({ previousCount: 0, nextCount: 2 })
    const onCard = commentNav(ordered, card.id)
    expect(onCard).toMatchObject({ previousCount: 0, nextCount: 1 })
    expect(onCard.next?.id).toBe(title.id)
  })

  test('read outdated once their layer changed after their round', async () => {
    const work = await branchWork()
    await work.round()
    const card = await work.bo.addThread(work.id, {
      anchor: { pieceId: 'card', frameId: 'frame-1' },
      body: 'One'
    })
    const badge = await work.bo.addThread(work.id, {
      anchor: { pieceId: 'badge', frameId: 'frame-1' },
      body: 'Two'
    })
    expect(outdatedUpdates(work.branch().threads, 1, new Set(['card']))).toEqual({
      mark: [card.id],
      clear: []
    })
    await work.store.setThreadsOutdated(work.id, [card.id, badge.id], true)
    expect(outdatedUpdates(work.branch().threads, 1, new Set(['card']))).toEqual({
      mark: [],
      clear: [badge.id]
    })
  })
})

describe('stage', () => {
  test('fits a screen, never past its own size', () => {
    const area = { x: 0, y: 0, width: 400, height: 200 }
    expect(fitView(area, { width: 2000, height: 1000 }, 0).zoom).toBe(1)
    const fitted = fitView(area, { width: 200, height: 1000 }, 0)
    expect(fitted.zoom).toBe(0.5)
    expect(toScreen(fitted, area, { x: 100, y: 0, width: 100, height: 100 }).x).toBe(50)
  })

  test('zooms about the pointer', () => {
    expect(zoomAt({ zoom: 1, x: 0, y: 0 }, 2, { x: 100, y: 100 })).toEqual({
      zoom: 2,
      x: -100,
      y: -100
    })
  })

  test('a click means the smallest changed layer under it', () => {
    const big = { id: 'big', rect: { x: 0, y: 0, width: 100, height: 100 } }
    const small = { id: 'small', rect: { x: 10, y: 10, width: 10, height: 10 } }
    expect(layerAt([big, small], { x: 12, y: 12 })?.id).toBe('small')
    expect(layerAt([big, small], { x: 200, y: 12 })).toBeNull()
  })

  test('draws an image at its bounds, in stage units', () => {
    const image = {
      bounds: { x: 5, y: 6, width: 200, height: 100 },
      scale: 2,
      pixels: { width: 400, height: 200, data: new Uint8Array(0) }
    }
    expect(imageBox(image)).toEqual({ x: 5, y: 6, width: 200, height: 100 })
  })
})

describe('opening', () => {
  test('opens a branch, on a screen or a comment if named', () => {
    openReview('branch-1')
    expect(reviewTarget.value).toEqual({ branchId: 'branch-1', frameId: null, threadId: null })
    openReview('branch-1', { frameId: 'frame-1' })
    expect(reviewTarget.value?.frameId).toBe('frame-1')
    closeReview()
    expect(reviewTarget.value).toBeNull()
  })
})
