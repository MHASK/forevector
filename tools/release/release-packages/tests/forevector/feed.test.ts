import { describe, expect, test } from 'bun:test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import {
  cargoVersion,
  developerIdentity,
  expandHome,
  feedURL,
  macAssets,
  passwordPath,
  releaseConfigSchema,
  updaterFeed
} from '#release/forevector/feed'
import { minisignPublicKey } from '#release/native/minisign'
import { decode } from 'js-base64'
import * as v from 'valibot'

import { resolveWorkspaceRoot } from '@open-pencil/package-artifacts-tools'

const root = await resolveWorkspaceRoot(import.meta.dirname)

describe('Forevector macOS releases', () => {
  test('the checked-in release config and updater key are valid', async () => {
    const config = v.parse(
      releaseConfigSchema,
      JSON.parse(await readFile(join(root, 'desktop/forevector-release.json'), 'utf8'))
    )
    expect(config.repository).toMatch(/^[\w.-]+\/[\w.-]+$/)
    const key = (await readFile(join(root, 'desktop/updater.key.pub'), 'utf8')).trim()
    expect(minisignPublicKey(decode(key)).keyId).toHaveLength(8)
  })

  test('rejects a team server that is not HTTPS', () => {
    const config = {
      repository: 'a/b',
      teamServer: 'http://example.com',
      notaryProfile: 'p',
      updaterKey: '~/k.key'
    }
    expect(v.is(releaseConfigSchema, config)).toBe(false)
    expect(v.is(releaseConfigSchema, { ...config, teamServer: '' })).toBe(true)
  })

  test('installed apps read the latest release, never a fixed tag', () => {
    expect(feedURL('MHASK/forevector')).toBe(
      'https://github.com/MHASK/forevector/releases/latest/download/latest.json'
    )
  })

  test('names assets by version and architecture', () => {
    expect(macAssets('Forevector', '0.18.0-beta.2', 'aarch64-apple-darwin')).toEqual({
      dmg: 'Forevector_0.18.0-beta.2_aarch64.dmg',
      archive: 'Forevector_0.18.0-beta.2_aarch64.app.tar.gz',
      signature: 'Forevector_0.18.0-beta.2_aarch64.app.tar.gz.sig'
    })
    expect(macAssets('Forevector', '1.0.0', 'universal-apple-darwin').dmg).toBe(
      'Forevector_1.0.0_universal.dmg'
    )
  })

  test('the feed points each Mac the build runs on at the release archive', () => {
    const input = {
      repository: 'o/r',
      version: '1.2.3',
      notes: 'Notes',
      archive: 'Forevector_1.2.3_universal.app.tar.gz',
      signature: 'c2ln',
      date: new Date('2026-12-03T10:00:00Z')
    }
    const universal = updaterFeed({ ...input, target: 'universal-apple-darwin' })
    expect(universal).toEqual({
      version: '1.2.3',
      notes: 'Notes',
      pub_date: '2026-12-03T10:00:00.000Z',
      platforms: {
        'darwin-aarch64': {
          signature: 'c2ln',
          url: 'https://github.com/o/r/releases/download/v1.2.3/Forevector_1.2.3_universal.app.tar.gz'
        },
        'darwin-x86_64': {
          signature: 'c2ln',
          url: 'https://github.com/o/r/releases/download/v1.2.3/Forevector_1.2.3_universal.app.tar.gz'
        }
      }
    })
    // An Apple silicon build offers nothing to Intel Macs, which could not run it.
    const silicon = updaterFeed({ ...input, target: 'aarch64-apple-darwin' })
    expect(Object.keys(silicon.platforms)).toEqual(['darwin-aarch64'])
  })

  test('finds the key password beside the key and expands the home folder', () => {
    expect(expandHome('~/.tauri/f.key', '/Users/me')).toBe('/Users/me/.tauri/f.key')
    expect(expandHome('/keys/f.key', '/Users/me')).toBe('/keys/f.key')
    expect(passwordPath('/Users/me/.tauri/f.key')).toBe('/Users/me/.tauri/f.password')
  })

  test('picks the only Developer ID Application identity', () => {
    const one = `  1) AAAA "Apple Development: A (X)"
  2) BBBB "Developer ID Application: Team (ABC123)"
  3) CCCC "Developer ID Application: Team (ABC123)"
     3 valid identities found`
    expect(developerIdentity(one)).toBe('Developer ID Application: Team (ABC123)')
    expect(() => developerIdentity('0 valid identities found')).toThrow('No Developer ID')
    expect(() =>
      developerIdentity(
        `"Developer ID Application: One (A1)"\n"Developer ID Application: Two (B2)"`
      )
    ).toThrow('APPLE_SIGNING_IDENTITY')
  })

  test('reads the crate version', () => {
    expect(
      cargoVersion('[package]\nname = "x"\nversion = "1.2.3"\n[dependencies]\nversion = "9"')
    ).toBe('1.2.3')
  })
})
