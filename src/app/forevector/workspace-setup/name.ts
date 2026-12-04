import { compact } from 'es-toolkit'

/**
 * Forevector: the name a new workspace starts with, from the domain of the person's email: a work
 * address names its company ("ada@acme.com" gives "Acme"), and a personal mailbox names
 * nothing, so the field starts empty. The person can change it either way.
 */

/** Mail services anyone signs up to, whose domain names no company. */
const PERSONAL_MAIL_DOMAINS = new Set([
  '126.com',
  '163.com',
  'aol.com',
  'fastmail.com',
  'gmail.com',
  'gmx.com',
  'gmx.de',
  'gmx.net',
  'googlemail.com',
  'hey.com',
  'hotmail.co.uk',
  'hotmail.com',
  'icloud.com',
  'live.com',
  'mac.com',
  'mail.com',
  'mail.ru',
  'me.com',
  'msn.com',
  'outlook.com',
  'pm.me',
  'proton.me',
  'protonmail.com',
  'qq.com',
  'rediffmail.com',
  'tuta.io',
  'tutanota.com',
  'web.de',
  'yahoo.co.in',
  'yahoo.co.uk',
  'yahoo.com',
  'yandex.com',
  'yandex.ru',
  'ymail.com',
  'zoho.com'
])

/** Second-level labels a country's domains put before its code, as in `acme.co.uk`. */
const SECOND_LEVEL = new Set(['ac', 'co', 'com', 'edu', 'gov', 'ne', 'net', 'or', 'org'])

/** The domain of an email address, lowercase, or null when it has none. */
export function emailDomain(email: string): string | null {
  const at = email.lastIndexOf('@')
  const domain =
    at === -1
      ? ''
      : email
          .slice(at + 1)
          .trim()
          .toLowerCase()
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) ? domain : null
}

/** Whether an address belongs to a mail service anyone signs up to, not to a company. */
export function isPersonalMailDomain(domain: string): boolean {
  if (PERSONAL_MAIL_DOMAINS.has(domain)) return true
  const [, ...parent] = domain.split('.')
  return parent.length > 1 && PERSONAL_MAIL_DOMAINS.has(parent.join('.'))
}

/** The company a work address names, its words capitalised; empty for a personal mailbox. */
export function workspaceNameFromEmail(email: string): string {
  const domain = emailDomain(email)
  if (!domain || isPersonalMailDomain(domain)) return ''
  const labels = domain.split('.').slice(0, -1)
  if (labels.length > 1 && SECOND_LEVEL.has(labels.at(-1) ?? '')) labels.pop()
  const company = labels.at(-1) ?? ''
  return compact(company.split('-'))
    .map((word) => word.slice(0, 1).toLocaleUpperCase() + word.slice(1))
    .join(' ')
}
