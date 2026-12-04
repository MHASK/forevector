import { describe, expect, test } from 'bun:test'

import { signInMethods } from '@/app/forevector/onboarding/sign-in'
import { newestFirst, ONBOARDING_RECENT_LIMIT } from '@/app/forevector/onboarding/start'

const emailPassword = { signIn: true, signUp: true, minimumPasswordLength: 8 }

describe('signInMethods', () => {
  test('offers each social provider the server names', () => {
    expect(signInMethods({ socialProviders: ['google', 'github'], emailPassword })).toEqual([
      'google',
      'github'
    ])
  })

  test('sends the person to the server’s own sign-in page when it has no provider', () => {
    expect(signInMethods({ socialProviders: [], emailPassword })).toEqual(['email'])
  })

  test('offers nothing before the server answers, or when it takes no sign-in', () => {
    expect(signInMethods(null)).toEqual([])
    expect(signInMethods({ socialProviders: [], emailPassword: undefined })).toEqual([])
    expect(
      signInMethods({ socialProviders: [], emailPassword: { ...emailPassword, signIn: false } })
    ).toEqual([])
  })
})

describe('newestFirst', () => {
  test('lists the newest files first, as many as the step shows', () => {
    const files = Array.from({ length: 8 }, (_, index) => ({ id: String(index), at: index }))
    const listed = newestFirst(files)
    expect(listed).toHaveLength(ONBOARDING_RECENT_LIMIT)
    expect(listed.map((file) => file.id)).toEqual(['7', '6', '5', '4', '3'])
  })
})
