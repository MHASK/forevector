import { describe, expect, test } from 'bun:test'

import {
  emailDomain,
  isPersonalMailDomain,
  workspaceNameFromEmail
} from '@/app/forevector/workspace-setup/name'

describe('workspaceNameFromEmail', () => {
  test('names the company a work address belongs to', () => {
    expect(workspaceNameFromEmail('ada@acme.com')).toBe('Acme')
    expect(workspaceNameFromEmail('grace@Acme.com')).toBe('Acme')
    expect(workspaceNameFromEmail('ana@design-studio.io')).toBe('Design Studio')
    expect(workspaceNameFromEmail('lee@acme.co.uk')).toBe('Acme')
    expect(workspaceNameFromEmail('kim@eng.acme.com')).toBe('Acme')
  })

  test('names nothing for a personal mailbox, so the field starts empty', () => {
    expect(workspaceNameFromEmail('someone@gmail.com')).toBe('')
    expect(workspaceNameFromEmail('someone@outlook.com')).toBe('')
    expect(workspaceNameFromEmail('someone@mail.yahoo.com')).toBe('')
    expect(workspaceNameFromEmail('someone@proton.me')).toBe('')
  })

  test('names nothing for what is not an address', () => {
    expect(workspaceNameFromEmail('')).toBe('')
    expect(workspaceNameFromEmail('mo')).toBe('')
    expect(workspaceNameFromEmail('mo@localhost')).toBe('')
  })
})

describe('emailDomain', () => {
  test('reads the domain in lowercase', () => {
    expect(emailDomain('Ada@Acme.com')).toBe('acme.com')
    expect(emailDomain('no-at-sign')).toBeNull()
  })

  test('tells personal mail services from companies', () => {
    expect(isPersonalMailDomain('gmail.com')).toBe(true)
    expect(isPersonalMailDomain('acme.com')).toBe(false)
  })
})
