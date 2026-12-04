/**
 * Forevector: the `<Name>.tomadora/` text format's fixed names and limits. One design file is one
 * folder of canonical JSON, so git diffs and merges it line by line (plan: `git-storage.md` §1).
 */

/** The format version `document.json` records; each step up is one migration (`migrations.ts`). */
export const TOMADORA_FORMAT_VERSION = 1

/** The folder's extension: `Checkout.tomadora/`. */
export const TOMADORA_EXTENSION = 'tomadora'

/** What `document.json` says it is. */
export const TOMADORA_FORMAT_ID = 'tomadora'

/** Where the folder's JSON Schema is published; a name only, never fetched. */
export const TOMADORA_SCHEMA_URL = `https://tomadora.com/schemas/tomadora-${TOMADORA_FORMAT_VERSION}.json`

export const DOCUMENT_FILE = 'document.json'
export const PAGE_FILE = 'page.json'
export const SECTION_FILE = 'section.json'
export const COMMENTS_FILE = 'comments.json'
export const MEMORY_FILE = 'memory.json'
export const DETACHED_FILE = 'detached.json'
export const DERIVED_SIDECAR = 'derived.json'
export const FIGMA_SIDECAR = 'figma.json'
export const FIG_SCHEMA_FILE = 'figma/schema.kiwi.deflate'
export const PAGES_DIR = 'pages'
export const INTERNAL_DIR = 'internal'
export const VARIABLES_DIR = 'variables'
export const ASSETS_DIR = 'assets'
export const BLOBS_DIR = 'blobs'
/** Variables whose collection the document no longer has. */
export const DETACHED_VARIABLES_FILE = `${VARIABLES_DIR}/_detached.json`

/** Byte fields up to this size stay inline as Base64; larger ones go to `blobs/`. */
export const INLINE_BYTES_MAX = 1024

/** The largest JSON file the reader takes. */
export const MAX_JSON_BYTES = 64 * 1024 * 1024
/** The largest asset (image or video clip) the reader takes. */
export const MAX_ASSET_BYTES = 1024 * 1024 * 1024
/** The largest blob or schema file the reader takes. */
export const MAX_BLOB_BYTES = 256 * 1024 * 1024
/** How deep layers nest before the reader stops, against a crafted file. */
export const MAX_DEPTH = 1024

/** The longest slug a file name takes from a layer's name. */
export const SLUG_MAX = 40
