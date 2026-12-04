import { assetURL, type UpdaterFeed } from './feed.ts'

/**
 * Forevector: what the Linux app adds to a release (`linux.ts`): an x86-64 .deb and AppImage, each
 * signed with the updater key, and their entries in the `latest.json` the macOS release writes.
 */
export const LINUX_TARGET = 'x86_64-unknown-linux-gnu'

/** The files a Linux release uploads, named as Tauri names its bundles. */
export function linuxAssets(productName: string, version: string) {
  const base = `${productName}_${version}_amd64`
  return {
    deb: `${base}.deb`,
    appImage: `${base}.AppImage`
  }
}

export type LinuxAssets = ReturnType<typeof linuxAssets>

/**
 * Copies of the bundles under names without the version, so download buttons can link
 * `releases/latest/download/<name>` and always get the newest build.
 */
export function linuxDownloads(productName: string): LinuxAssets {
  return {
    deb: `${productName}-linux-amd64.deb`,
    appImage: `${productName}-linux-x86_64.AppImage`
  }
}

/**
 * The updater looks for `linux-x86_64-<installer>` first and `linux-x86_64` after it, and installs
 * what it downloads the way the running app was installed: an AppImage replaces itself, and a .deb
 * install takes only a .deb (`dpkg -i`), refusing anything else. So the .deb has its own entry,
 * and the AppImage answers the plain one, which is what installs from before the split ask for.
 */
export function linuxPlatforms(
  repository: string,
  version: string,
  assets: LinuxAssets,
  signatures: { deb: string; appImage: string }
): UpdaterFeed['platforms'] {
  const appImage = {
    signature: signatures.appImage,
    url: assetURL(repository, version, assets.appImage)
  }
  return {
    'linux-x86_64': appImage,
    'linux-x86_64-appimage': appImage,
    'linux-x86_64-deb': {
      signature: signatures.deb,
      url: assetURL(repository, version, assets.deb)
    }
  }
}

/** A feed with the Linux entries added, for the same version; other platforms stay as they are. */
export function withLinux(feed: UpdaterFeed, version: string, linux: UpdaterFeed['platforms']) {
  if (feed.version !== version) {
    throw new Error(`The feed offers ${feed.version}, but the Linux build is ${version}`)
  }
  return { ...feed, platforms: { ...feed.platforms, ...linux } }
}

/** `SHA256SUMS` with these files' lines put in, replacing older lines for the same names. */
export function withSums(sums: string, lines: readonly string[]): string {
  const names = new Set(lines.map((line) => line.split(/\s+/).at(-1)))
  const kept = sums
    .split('\n')
    .filter((line) => line.trim() && !names.has(line.split(/\s+/).at(-1)))
  return `${[...kept, ...lines].join('\n')}\n`
}
