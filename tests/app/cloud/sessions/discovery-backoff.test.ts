import { afterEach, beforeEach, describe, expect, setSystemTime, spyOn, test } from 'bun:test'

import { fetchStub } from '@open-pencil/test-support/fetch'

import { DISCOVERY_RETRY_MS, discoverCloudServer } from '@/app/cloud/sessions/connection'

import { cloudDiscoveryFixture } from '#tests/helpers/cloud/discovery'

/*
 * Forevector: a server whose discovery fails, as one that is down or refuses this page's origin
 * does, is not asked again until a wait that doubles with each failure; a check the person starts
 * asks at once.
 */

let up = false
let asked = 0
const START = new Date('2026-12-04T10:00:00.000Z').getTime()

beforeEach(() => {
  up = false
  asked = 0
  setSystemTime(START)
  spyOn(globalThis, 'fetch').mockImplementation(
    fetchStub(async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input))
      if (url.pathname === '/.well-known/tomadora') asked += 1
      if (!up) throw new TypeError('Failed to fetch')
      return Response.json(cloudDiscoveryFixture(url.origin))
    })
  )
})

afterEach(() => {
  setSystemTime()
})

const at = (ms: number) => setSystemTime(START + ms)

describe('Cloud discovery after a failure', () => {
  test('waits longer after each failure before asking again', async () => {
    const server = 'https://down.example.com'
    await expect(discoverCloudServer(server)).rejects.toThrow()
    expect(asked).toBe(1)

    // Everything that asks meanwhile gets the same failure, without a request.
    await expect(discoverCloudServer(server)).rejects.toThrow()
    at(DISCOVERY_RETRY_MS.first - 1)
    await expect(discoverCloudServer(server)).rejects.toThrow()
    expect(asked).toBe(1)

    at(DISCOVERY_RETRY_MS.first)
    await expect(discoverCloudServer(server)).rejects.toThrow()
    expect(asked).toBe(2)
    // The second failure waits twice as long.
    at(DISCOVERY_RETRY_MS.first * 2)
    await expect(discoverCloudServer(server)).rejects.toThrow()
    expect(asked).toBe(2)
    at(DISCOVERY_RETRY_MS.first * 3)
    await expect(discoverCloudServer(server)).rejects.toThrow()
    expect(asked).toBe(3)
  })

  test('asks at once when the person checks, and keeps an answer once it comes', async () => {
    const server = 'https://later.example.com'
    await expect(discoverCloudServer(server)).rejects.toThrow()
    up = true
    await expect(discoverCloudServer(server)).rejects.toThrow()
    expect(asked).toBe(1)

    const found = await discoverCloudServer(server, { now: true })
    expect(found.apiURL).toBe(`${server}/api`)
    expect(asked).toBe(2)
    await discoverCloudServer(server)
    expect(asked).toBe(2)
  })

  test('never waits longer than the longest wait', async () => {
    const server = 'https://gone.example.com'
    for (let failure = 0; failure < 12; failure++) {
      await expect(discoverCloudServer(server, { now: true })).rejects.toThrow()
    }
    at(DISCOVERY_RETRY_MS.longest)
    const before = asked
    await expect(discoverCloudServer(server)).rejects.toThrow()
    expect(asked).toBe(before + 1)
  })
})
