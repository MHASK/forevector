import { describe, expect, test } from 'bun:test'

import { FUNDING_URL, validateFunding } from '#package-quality/checks/funding'

const manifest = { name: '@onnich/example', version: '1.0.0' }
const fork = { name: '@onnich/taffy', version: '1.0.0' }

describe('funding metadata', () => {
  test('allows our own packages to leave funding out', () => {
    expect(validateFunding(manifest)).toEqual([])
  })

  test('refuses a funding page while Onnich has none', () => {
    expect(FUNDING_URL).toBeUndefined()
    expect(
      validateFunding({ ...manifest, funding: 'https://example.com' }).map(({ message }) => message)
    ).toEqual(['must be omitted: there is no funding page'])
  })

  test('rejects funding on third-party builds and thin wrappers', () => {
    expect(validateFunding(fork)).toEqual([])
    expect(
      validateFunding({ ...fork, funding: 'https://example.com' }).map(({ message }) => message)
    ).toEqual(['must be omitted: a build of the Taffy layout engine'])
  })
})
