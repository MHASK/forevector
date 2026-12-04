import { fileURLToPath } from 'node:url'

import { resolveWorkspaceRoot } from '@open-pencil/package-artifacts-tools/workspace'

export const repositoryRoot = await resolveWorkspaceRoot(fileURLToPath(import.meta.url))
export const targets = ['web', 'docs', 'desktop'] as const
export type BrandTarget = (typeof targets)[number]

export const brand = {
  // Forevector: the Tomadora dino rising from the bottom of a cream squircle. The badge is the
  // icon, so platforms that want an opaque square get the same cream behind it.
  background: '#FFF1DE',
  /** The dino's red-orange, for the one place the art cannot go: the BIMI logo. */
  accent: '#F15A3B',
  /** Monochrome mark for light interfaces. */
  darkBackground: '#1E1E1E',
  /** Monochrome mark for dark interfaces. */
  monoLight: '#FFFFFF',
  darkPalette: {
    body: '#F5DFC3'
  },
  darkGridOpacity: 0.6,
  /** macOS icon grid: an 824px body centered on 1024, with a soft shadow under it. */
  tileInset: 100,
  shadow: { offsetY: 12, blur: 14, opacity: 0.28 },
  /** Android crops to the central 80% circle; the badge sits on the bottom edge at this size. */
  maskableScale: 0.8,
  /** How far from the center the mark may reach in the BIMI logo, which mail apps crop to a circle. */
  bimiReach: 0.84
} as const

export const webFiles = [
  'brand/favicon.svg',
  'brand/favicon-96x96.png',
  'favicon.ico',
  'apple-touch-icon.png',
  'brand/app-icon.svg',
  'brand/app-icon-1024.png',
  'brand/bimi.svg',
  'brand/mark.svg',
  'brand/mark-dark.svg',
  'brand/mark-micro.svg',
  'brand/mark-micro-dark.svg',
  'brand/mark-mono.svg',
  'brand/mark-mono-dark.svg'
] as const

export const pwaFiles = [
  'brand/pwa-192.png',
  'brand/pwa-512.png',
  'brand/pwa-maskable-512.png'
] as const

export const desktopFiles = [
  '32x32.png',
  '128x128.png',
  '128x128@2x.png',
  'icon.png',
  'icon.icns',
  'icon.ico',
  'Square30x30Logo.png',
  'Square44x44Logo.png',
  'Square71x71Logo.png',
  'Square89x89Logo.png',
  'Square107x107Logo.png',
  'Square142x142Logo.png',
  'Square150x150Logo.png',
  'Square284x284Logo.png',
  'Square310x310Logo.png',
  'StoreLogo.png'
] as const

export function targetDirectory(target: BrandTarget): string {
  switch (target) {
    case 'web':
      return 'public'
    case 'docs':
      return 'packages/docs/public'
    case 'desktop':
      return 'desktop/icons'
  }
}

export function targetFiles(target: BrandTarget): readonly string[] {
  if (target === 'desktop') return desktopFiles
  if (target === 'web') return [...webFiles, ...pwaFiles]
  return webFiles
}
