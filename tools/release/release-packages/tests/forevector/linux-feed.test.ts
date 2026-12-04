import { describe, expect, test } from 'bun:test'

import { macDownloads, updaterFeed } from '#release/forevector/feed'
import {
  linuxAssets,
  linuxDownloads,
  linuxPlatforms,
  withLinux,
  withSums
} from '#release/forevector/linux-feed'

const repository = 'MHASK/forevector'
const version = '0.18.0-beta.3'

describe('the Linux release', () => {
  test('names its bundles as Tauri does', () => {
    expect(linuxAssets('Tomadora', version)).toEqual({
      deb: 'Tomadora_0.18.0-beta.3_amd64.deb',
      appImage: 'Tomadora_0.18.0-beta.3_amd64.AppImage'
    })
  })

  test('adds Linux beside macOS in one feed, the .deb under its own installer key', () => {
    const mac = updaterFeed({
      repository,
      version,
      notes: 'Notes',
      target: 'aarch64-apple-darwin',
      archive: 'Tomadora_0.18.0-beta.3_aarch64.app.tar.gz',
      signature: 'mac-signature',
      date: new Date('2026-12-04T00:00:00Z')
    })
    const linux = linuxPlatforms(repository, version, linuxAssets('Tomadora', version), {
      deb: 'deb-signature',
      appImage: 'appimage-signature'
    })
    const feed = withLinux(mac, version, linux)
    expect(Object.keys(feed.platforms).toSorted()).toEqual([
      'darwin-aarch64',
      'linux-x86_64',
      'linux-x86_64-appimage',
      'linux-x86_64-deb'
    ])
    expect(feed.platforms['darwin-aarch64']).toEqual(mac.platforms['darwin-aarch64'])
    expect(feed.platforms['linux-x86_64']).toEqual({
      signature: 'appimage-signature',
      url: `https://github.com/${repository}/releases/download/v${version}/Tomadora_${version}_amd64.AppImage`
    })
    expect(feed.platforms['linux-x86_64-deb']?.url).toEndWith('_amd64.deb')
    expect(feed.platforms['linux-x86_64-deb']?.signature).toBe('deb-signature')
  })

  test('names download copies without the version, for latest/download links', () => {
    expect(linuxDownloads('Tomadora')).toEqual({
      deb: 'Tomadora-linux-amd64.deb',
      appImage: 'Tomadora-linux-x86_64.AppImage'
    })
    expect(macDownloads('Tomadora', 'aarch64-apple-darwin')).toEqual(['Tomadora-mac-arm64.dmg'])
    expect(macDownloads('Tomadora', 'universal-apple-darwin')).toEqual([
      'Tomadora-mac-arm64.dmg',
      'Tomadora-mac-x64.dmg'
    ])
  })

  test('refuses a feed for another version', () => {
    const mac = { version: '0.18.0-beta.2', notes: '', pub_date: '', platforms: {} }
    expect(() => withLinux(mac, version, {})).toThrow('0.18.0-beta.2')
  })

  test('puts its checksums into SHA256SUMS, replacing older lines for the same files', () => {
    const sums = 'aaa  Tomadora.dmg\nbbb  latest.json\n'
    expect(withSums(sums, ['ccc  Tomadora.deb', 'ddd  latest.json'])).toBe(
      'aaa  Tomadora.dmg\nccc  Tomadora.deb\nddd  latest.json\n'
    )
  })
})
