/**
 * Forevector: format upgrades. Each version step is one up-migration over the folder as read,
 * chained on read, so a folder written by any older Tomadora opens. A folder from a newer one is
 * read as it is and opened read-only, since an older app would drop what it does not know. The
 * app commits an upgrade on its own, before any edit, so it never hides inside a design change.
 */
import { TOMADORA_FORMAT_VERSION } from './constants'

/** A folder as read: its manifest and every other JSON file, by its path in the folder. */
export interface ParsedFolder {
  /** `document.json`. */
  manifest: Record<string, unknown>
  files: Map<string, unknown>
}

/** Turns a folder of version `n` into version `n + 1`. */
export type FolderMigration = (folder: ParsedFolder) => ParsedFolder

/** The migrations, by the version each starts from. Version 1 is the first; none yet. */
export const FOLDER_MIGRATIONS: ReadonlyMap<number, FolderMigration> = new Map()

/**
 * `folder`, written as version `from`, as version `to`, through every migration between; throws
 * when one is missing.
 */
export function migrateFolder(
  folder: ParsedFolder,
  from: number,
  to: number = TOMADORA_FORMAT_VERSION,
  migrations: ReadonlyMap<number, FolderMigration> = FOLDER_MIGRATIONS
): ParsedFolder {
  let current = folder
  for (let version = from; version < to; version++) {
    const migrate = migrations.get(version)
    if (!migrate) throw new Error(`No migration from format version ${version}`)
    current = migrate(current)
    current.manifest.formatVersion = version + 1
  }
  return current
}
