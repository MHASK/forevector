import { describe, expect, test } from 'bun:test'

import { webAddressProblem } from '@/app/forevector/import-url/address'

const typed = (address: string) => webAddressProblem(new URL(address), { typed: true })
const agent = (address: string) => webAddressProblem(new URL(address), { typed: false })

describe('import from URL addresses', () => {
  test('public web pages may be imported', () => {
    expect(typed('https://example.com/pricing')).toBeNull()
    expect(agent('http://93.184.216.34/')).toBeNull()
    expect(agent('https://[2606:4700::1111]/')).toBeNull()
  })

  test('only http and https', () => {
    expect(typed('file:///etc/passwd')).toBe('scheme')
    expect(typed('ftp://example.com/')).toBe('scheme')
    expect(agent('data:text/html,hi')).toBe('scheme')
  })

  test('this computer only when the person typed it', () => {
    for (const address of [
      'http://localhost:5173/',
      'http://app.localhost/',
      'http://127.0.0.1:8080/',
      'http://[::1]/',
      'http://2130706433/'
    ]) {
      expect(typed(address)).toBeNull()
      expect(agent(address)).toBe('loopback')
    }
  })

  test('never the local network', () => {
    for (const address of [
      'http://192.168.1.10/',
      'http://10.0.0.5/',
      'http://172.20.3.4/',
      'http://169.254.169.254/latest/meta-data/',
      'http://100.64.0.1/',
      'http://0.0.0.0/',
      'http://[fd00::1]/',
      'http://[fe80::1]/',
      'http://[::ffff:192.168.0.1]/',
      'http://printer/',
      'http://nas.local/',
      'http://wiki.corp/'
    ]) {
      expect(typed(address)).toBe('private')
      expect(agent(address)).toBe('private')
    }
  })
})
