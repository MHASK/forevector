import { fileURLToPath } from 'node:url'

import { resolveWorkspaceRoot } from '@onnich/package-artifacts-tools/workspace'

export const repositoryRoot = await resolveWorkspaceRoot(fileURLToPath(import.meta.url))
export const targets = ['web', 'docs', 'desktop'] as const
export type BrandTarget = (typeof targets)[number]

export const brand = {
  // The Onnich mark (a pill, a dot and a play triangle) in ink on a sand squircle. Sand
  // is the app's accent and ink the color on it (`--color-accent` and `--color-on-accent` in
  // `src/theme/aura.css`), so the icon wears the interface's own pair.
  background: '#CCA694',
  /** The mark on the sand tile and on light interfaces. */
  foreground: '#141110',
  /** The mark on dark interfaces: their text color (`--color-surface`). */
  paper: '#EAE8E6',
  /** Monochrome mark for light interfaces. */
  darkBackground: '#1E1E1E',
  /** Monochrome mark for dark interfaces. */
  monoLight: '#FFFFFF',
  /** The tile's corner: a superellipse of this exponent, close to the macOS icon shape. */
  squircleExponent: 5,
  /** The mark's 48-unit box as a share of the tile, and the 16px hinted master's at small sizes. */
  glyph: 0.59,
  microGlyph: 0.74,
  /** The pill carries the mark's weight on its left: on a tile the mark moves right 1.5 of 48. */
  opticalShift: 1.5 / 48,
  /** macOS icon grid: an 824px body centered on 1024, with a soft shadow under it. */
  tileInset: 100,
  shadow: { offsetY: 12, blur: 14, opacity: 0.28 },
  /** Android crops to the central 80% circle; the mark shrinks to fit inside it. */
  maskableScale: 0.8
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
  'brand/pwa-maskable-512.png',
  'brand/pwa-monochrome-512.png'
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
