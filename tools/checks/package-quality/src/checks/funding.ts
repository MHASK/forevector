import type { PackageDiagnostic, PackageManifest } from '@onnich/package-artifacts-tools'

/**
 * The funding page our own packages may name. Onnich has none yet, so `funding` is
 * left out of every package; name a page here to allow it again.
 */
export const FUNDING_URL: string | undefined = undefined

/** Published packages that must not ask for funding, because the work in them is someone else's. */
export const UNFUNDED_PACKAGES: Readonly<Record<string, string>> = {
  '@onnich/canvaskit': 'a build of Skia’s CanvasKit',
  '@onnich/html-engine': 'a thin wrapper around Blitz and Stylo',
  '@onnich/taffy': 'a build of the Taffy layout engine'
}

/** A package may leave `funding` out; when it names one, it must be `FUNDING_URL`. */
export function validateFunding(manifest: PackageManifest): PackageDiagnostic[] {
  if (manifest.funding === undefined) return []
  const report = (message: string) => [{ field: 'funding', message, packageName: manifest.name }]
  const reason = UNFUNDED_PACKAGES[manifest.name]
  if (reason) return report(`must be omitted: ${reason}`)
  if (FUNDING_URL === undefined) return report('must be omitted: there is no funding page')
  return manifest.funding === FUNDING_URL ? [] : report(`must be ${FUNDING_URL}`)
}
