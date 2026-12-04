import { describe, expect, test } from 'bun:test'

import { importableAddress, pastedWebAddress } from '@/app/forevector/import-url/paste'

describe('a pasted web address', () => {
  test('is a whole http or https address with nothing around it', () => {
    expect(pastedWebAddress('https://example.com/pricing')?.href).toBe(
      'https://example.com/pricing'
    )
    expect(pastedWebAddress('  http://localhost:5173/  \n')?.href).toBe('http://localhost:5173/')
    for (const text of [
      'example.com',
      'see https://example.com',
      'https://example.com and more',
      'mailto:hi@example.com',
      ['javascript', 'alert(1)'].join(':'),
      'ftp://example.com/file',
      `https://example.com/${'a'.repeat(2100)}`,
      ''
    ]) {
      expect(pastedWebAddress(text)).toBeNull()
    }
  })

  test('is offered for import when public, or this computer’s own, never its network', () => {
    const offered = (text: string) => {
      const url = pastedWebAddress(text)
      return url !== null && importableAddress(url)
    }
    expect(offered('https://example.com/')).toBe(true)
    expect(offered('http://localhost:3000/')).toBe(true)
    expect(offered('http://192.168.1.20/')).toBe(false)
    expect(offered('http://169.254.169.254/latest/meta-data/')).toBe(false)
    expect(offered('http://printer/')).toBe(false)
  })
})
