import { readFile, rm } from 'node:fs/promises'
import { isAbsolute, join, posix } from 'node:path'

import * as v from 'valibot'

import { writeFileAtomic } from '@open-pencil/core/node/fs'

/**
 * Records which document and page generated each file in a Storybook output folder, so a
 * re-export replaces its own stories and leaves every other file alone. Forevector: written under
 * the rebranded name; upstream's {@link LEGACY_MANIFEST_FILE} is still read.
 */
export const MANIFEST_FILE = '.tomadora-stories.json'
/** The name upstream wrote the manifest under, read when a folder has no {@link MANIFEST_FILE}. */
const LEGACY_MANIFEST_FILE = '.openpencil-stories.json'

/** Files the export writes directly in the output folder: stories and generated components. */
const OWN_FILE = /^[^/]+\.(stories\.ts|vue|tsx|module\.css)$/
/** A variant's design image, in its story's `<Name>.design/` folder. */
const DESIGN_IMAGE = /^[^/]+\.design\/[^/]+\.png$/
/**
 * A document's shared files in `tomadora/<document>/`: its fonts and design tokens. Forevector:
 * upstream's `openpencil/<document>/` still counts, so a re-export removes what it wrote there.
 */
const SHARED_FILE =
  /^(tomadora|openpencil)\/[^/]+\/(fonts\.css|tokens\.css|fonts\/[^/]+\.(woff2|woff|otf|ttf))$/

/**
 * A file the export writes: a story, a generated component and its stylesheet, a design image,
 * or a document's fonts and tokens. The manifest is read from disk and may have been edited, so
 * nothing it lists may point anywhere else.
 */
export function isGeneratedPath(path: string): boolean {
  if (isAbsolute(path) || posix.normalize(path) !== path || path.startsWith('..')) return false
  return OWN_FILE.test(path) || DESIGN_IMAGE.test(path) || SHARED_FILE.test(path)
}

const storyOwnerSchema = v.object({ source: v.string(), page: v.string() })

const manifestSchema = v.object({
  version: v.literal(1),
  files: v.record(
    v.pipe(v.string(), v.check(isGeneratedPath, 'Expected a path the Storybook export writes.')),
    storyOwnerSchema
  )
})

export type StoryOwner = v.InferOutput<typeof storyOwnerSchema>
export type StoryManifest = v.InferOutput<typeof manifestSchema>

/** The text of the manifest at `path`, or null when there is none. */
async function readManifestText(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null
    throw error
  }
}

export async function readManifest(outputDir: string): Promise<StoryManifest> {
  let path = join(outputDir, MANIFEST_FILE)
  let text = await readManifestText(path)
  // Forevector: a folder last exported before the rename has only upstream's manifest.
  if (text === null) {
    path = join(outputDir, LEGACY_MANIFEST_FILE)
    text = await readManifestText(path)
  }
  if (text === null) return { version: 1, files: {} }
  const result = v.safeParse(v.pipe(v.string(), v.parseJson(), manifestSchema), text)
  if (!result.success)
    throw new Error(
      `${path} is not a valid Tomadora stories manifest; remove it together with the stories it listed, then export again.`
    )
  return result.output
}

/**
 * Written all at once, so a failed write keeps the old one. Forevector: upstream's manifest,
 * whose entries the new one carries on, goes once the new one is written.
 */
export async function writeManifest(outputDir: string, manifest: StoryManifest): Promise<void> {
  await writeFileAtomic(join(outputDir, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`)
  await rm(join(outputDir, LEGACY_MANIFEST_FILE), { force: true })
}
