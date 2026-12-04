/**
 * Forevector: the files Home's list and Board show, and the rules both read them by: which entry
 * of the work store holds a file's archive mark, the list's search, filters and sort (aura-shell
 * `components/ui/cloud-home.tsx:104-151`), and the Board's projects and columns
 * (`components/ui/workspace-dashboard.tsx:57-134`). A file has no stage of its own: its tasks do
 * (`@/app/forevector/versions/board`); the store still keeps the stage files once had, which
 * nothing here shows or sets. Plain data in, plain data out; the sources and the store are read
 * in `use.ts`.
 */
import type { DocumentKind } from '@open-pencil/scene-graph'

import { STAGES } from '@/app/forevector/work/model'
import type { FileEntry, FileRef, Stage, WorkSnapshot } from '@/app/forevector/work/types'

/** Where a file is filed: a project, Drafts, the storage bucket, or another place. */
export interface HomeProject {
  id: string
  name: string
}

/** A file Home knows, from any of its sources. */
export interface HomeFile<Source = unknown> {
  /** Unique across the sources, for the list's keys. */
  id: string
  name: string
  /**
   * Where the work store keeps its archive mark, and the key its tasks name it by; null for a
   * canvas project, which takes neither.
   */
  ref: FileRef | null
  project: HomeProject
  /** Who made it, by account id, when its server says. */
  ownerId: string | null
  /** When it was made, in ms, when its source says. */
  createdAt: number | null
  /** Last active: the later of this device's last view and anyone's last change, in ms. */
  activeAt: number
  kind?: DocumentKind
  /** What the file is, in its editors' words: its server's description. */
  summary: string | null
  source: Source
}

/** A file with what the work store says of it. */
export interface HomeRow<Source = unknown> extends HomeFile<Source> {
  archived: boolean
}

/**
 * One file per work key, each under the first source that listed it; later sources only move its
 * last activity on. Files without a key stay as they are.
 */
export function mergeHomeFiles<S>(files: readonly HomeFile<S>[]): HomeFile<S>[] {
  const byKey = new Map<string, HomeFile<S>>()
  const merged: HomeFile<S>[] = []
  for (const file of files) {
    const key = file.ref?.key
    const first = key === undefined ? undefined : byKey.get(key)
    if (first) {
      first.activeAt = Math.max(first.activeAt, file.activeAt)
      continue
    }
    const copy = { ...file }
    if (key !== undefined) byKey.set(key, copy)
    merged.push(copy)
  }
  return merged
}

/** The store's entry for a file: under its key, wherever it was moved. */
function entryOf(file: HomeFile, snapshot: WorkSnapshot): FileEntry | undefined {
  return file.ref ? snapshot.files.get(file.ref.key) : undefined
}

/**
 * Each file with its archive mark from the store: not archived until someone says otherwise. A
 * file the store already holds is written where the store holds it.
 */
export function joinWork<S>(files: readonly HomeFile<S>[], snapshot: WorkSnapshot): HomeRow<S>[] {
  return files.map((file) => {
    const entry = entryOf(file, snapshot)
    return {
      ...file,
      ref: entry ? { key: entry.key, space: entry.space } : file.ref,
      archived: Boolean(entry?.archived)
    }
  })
}

/**
 * Whether the store holds the space a file is written to, and the person may write to it (a
 * viewer's writes reject), so its archive mark can be changed here.
 */
export function writable(row: Pick<HomeFile, 'ref'>, snapshot: WorkSnapshot): boolean {
  const space = row.ref ? snapshot.spaces.get(row.ref.space) : undefined
  return space !== undefined && space.role !== 'viewer'
}

// The list (cloud-home.tsx)

/** Which archived files show: none, all, or only those (cloud-home.tsx:282-292). */
export type ArchivedFilter = 'active' | 'all' | 'archived'
/** The list's order (cloud-home.tsx:293-304): Last active, Newest, Name, Project. */
export type HomeListSort = 'lastActive' | 'created' | 'name' | 'project'
/**
 * The columns a row can show (cloud-home.tsx:31-45, less what Home has no data for). Open work,
 * the file's open tasks, stands where Aura's line changes do.
 */
export type HomeListColumn = 'openWork' | 'project' | 'projectIcon' | 'owner' | 'lastActive'

export const HOME_LIST_SORTS: readonly HomeListSort[] = ['lastActive', 'created', 'name', 'project']
export const HOME_LIST_COLUMNS: readonly HomeListColumn[] = [
  'openWork',
  'project',
  'projectIcon',
  'owner',
  'lastActive'
]
/** What a row shows at first (cloud-home.tsx:97-103): all but the project's icon. */
export const HOME_LIST_DISPLAY: readonly HomeListColumn[] = [
  'openWork',
  'project',
  'owner',
  'lastActive'
]
export const ARCHIVED_FILTERS: readonly ArchivedFilter[] = ['active', 'all', 'archived']

export interface HomeListFilter {
  query: string
  owners: readonly string[]
  projects: readonly string[]
  archived: ArchivedFilter
}

/** What the list starts with: everything open, nothing archived (cloud-home.tsx:91-95). */
export function startingFilter(projects: readonly string[] = []): HomeListFilter {
  return { query: '', owners: [], projects, archived: 'active' }
}

/**
 * Whether the filter is still the one the list started with, so an empty list means there is
 * nothing there rather than that the filters hide it (cloud-home.tsx:104-111).
 */
export function filterUntouched(filter: HomeListFilter, start: HomeListFilter): boolean {
  const same = (a: readonly string[], b: readonly string[]) =>
    a.length === b.length && a.every((id) => b.includes(id))
  return (
    filter.query === start.query &&
    filter.archived === start.archived &&
    same(filter.owners, start.owners) &&
    same(filter.projects, start.projects)
  )
}

/** Adds `id` to the ids, or takes it out (cloud-home.tsx:116-117). */
export function toggled<Id extends string>(ids: readonly Id[], id: Id): Id[] {
  return ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]
}

/** The rows the filter keeps (cloud-home.tsx:125-140); `query` matches the name and the project. */
export function filterRows<S>(
  rows: readonly HomeRow<S>[],
  filter: HomeListFilter,
  locale: string
): HomeRow<S>[] {
  const query = filter.query.trim().toLocaleLowerCase(locale)
  return rows.filter(
    (row) =>
      (filter.archived === 'all' || (filter.archived === 'archived') === row.archived) &&
      (!filter.owners.length || filter.owners.includes(row.ownerId ?? '')) &&
      (!filter.projects.length || filter.projects.includes(row.project.id)) &&
      `${row.name} ${row.project.name}`.toLocaleLowerCase(locale).includes(query)
  )
}

/** The rows in the chosen order (cloud-home.tsx:141-151). */
export function sortRows<S>(
  rows: readonly HomeRow<S>[],
  sort: HomeListSort,
  locale: string
): HomeRow<S>[] {
  const compare = (a: string, b: string) => a.localeCompare(b, locale)
  return rows.toSorted((a, b) => {
    if (sort === 'name') return compare(a.name, b.name)
    if (sort === 'project') return compare(a.project.name, b.project.name)
    if (sort === 'created') return (b.createdAt ?? b.activeAt) - (a.createdAt ?? a.activeAt)
    return b.activeAt - a.activeAt
  })
}

/** The projects the files are filed under, each once, in the order the files list them. */
export function projectsOf(rows: readonly Pick<HomeFile, 'project'>[]): HomeProject[] {
  const projects = new Map<string, HomeProject>()
  for (const { project } of rows) if (!projects.has(project.id)) projects.set(project.id, project)
  return [...projects.values()]
}

/** The index a row's key moves focus to (cloud-home.tsx:345-368), or null for any other key. */
export function rowFocusTarget(key: string, index: number, count: number): number | null {
  if (index < 0 || count === 0) return null
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  if (key === 'ArrowDown') return Math.min(count - 1, index + 1)
  if (key === 'ArrowUp') return Math.max(0, index - 1)
  return null
}

// Teammates (cloud-workspace.tsx, cloudplace/cloudRows.ts)

/** How many grounds a teammate's face can take (`AVATAR_COLORS`, cloudRows.ts:59). */
export const MEMBER_COLORS = 6

/** The ground a teammate's face takes, 1 to `MEMBER_COLORS`, by their id (cloudRows.ts:61-65, 86). */
export type MemberColor = 1 | 2 | 3 | 4 | 5 | 6
const MEMBER_COLOR_LIST: readonly MemberColor[] = [1, 2, 3, 4, 5, 6]

export function memberColor(id: string): MemberColor {
  let hash = 0
  for (let index = 0; index < id.length; index++) hash = (hash * 31 + id.charCodeAt(index)) | 0
  return MEMBER_COLOR_LIST[Math.abs(hash) % MEMBER_COLORS] ?? 1
}

// The Board (workspace-dashboard.tsx)

/** Cards a column shows before "Show N more" (workspace-dashboard.tsx:134, 189). */
export const BOARD_COLUMN_CAP = 10
/** The tabs shown before the rest go under More (workspace-dashboard.tsx:77, 89). */
export const BOARD_PROJECT_TABS = 5
/** The tab for every project (workspace-dashboard.tsx:57, 77). */
export const ALL_PROJECTS = 'all'

/**
 * The project tab the Board shows: the one picked, or every project when it has gone or none was
 * picked (workspace-dashboard.tsx:63-65).
 */
export function boardProject(projects: readonly HomeProject[], picked: string | null): string {
  return projects.some((project) => project.id === picked) ? (picked ?? ALL_PROJECTS) : ALL_PROJECTS
}

/**
 * The stage one column along, toward Done for `1` and Backlog for `-1`, or none past either end
 * (workspace-dashboard.tsx:150-158).
 */
export function stageStep(stage: Stage, step: 1 | -1): Stage | undefined {
  return STAGES[STAGES.indexOf(stage) + step]
}
