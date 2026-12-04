import { IS_BROWSER, IS_TAURI } from '@open-pencil/core/constants'

export {
  IS_BROWSER,
  IS_TAURI,
  SELECTION_COLOR,
  COMPONENT_COLOR,
  SNAP_COLOR,
  CANVAS_BG_COLOR,
  SNAP_THRESHOLD_SCREEN_PX,
  RULER_SIZE,
  RULER_BG_COLOR,
  RULER_TICK_COLOR,
  RULER_TEXT_COLOR,
  RULER_BADGE_HEIGHT,
  RULER_BADGE_PADDING,
  RULER_BADGE_RADIUS,
  RULER_BADGE_EXCLUSION,
  RULER_TEXT_BASELINE,
  RULER_MAJOR_TICK,
  RULER_MINOR_TICK,
  RULER_HIGHLIGHT_ALPHA,
  PEN_HANDLE_RADIUS,
  PEN_VERTEX_RADIUS,
  PEN_CLOSE_RADIUS_BOOST,
  PEN_PATH_STROKE_WIDTH,
  PARENT_OUTLINE_ALPHA,
  PARENT_OUTLINE_DASH,
  DEFAULT_FONT_FAMILY,
  DEFAULT_FONT_SIZE,
  LABEL_FONT_SIZE,
  SIZE_FONT_SIZE,
  HANDLE_HALF_SIZE,
  LABEL_OFFSET_Y,
  SIZE_PILL_PADDING_X,
  SIZE_PILL_PADDING_Y,
  SIZE_PILL_HEIGHT,
  SIZE_PILL_RADIUS,
  SIZE_PILL_TEXT_OFFSET_Y,
  MARQUEE_FILL_ALPHA,
  SELECTION_DASH_ALPHA,
  DROP_HIGHLIGHT_ALPHA,
  DROP_HIGHLIGHT_STROKE,
  LAYOUT_INDICATOR_STROKE,
  SECTION_CORNER_RADIUS,
  SECTION_TITLE_HEIGHT,
  SECTION_TITLE_PADDING_X,
  SECTION_TITLE_RADIUS,
  SECTION_TITLE_FONT_SIZE,
  SECTION_TITLE_GAP,
  COMPONENT_SET_DASH,
  COMPONENT_SET_DASH_GAP,
  COMPONENT_SET_BORDER_WIDTH,
  COMPONENT_LABEL_FONT_SIZE,
  COMPONENT_LABEL_GAP,
  COMPONENT_LABEL_ICON_SIZE,
  COMPONENT_LABEL_ICON_GAP,
  RULER_TARGET_PIXEL_SPACING,
  RULER_MAJOR_TOLERANCE
} from '@open-pencil/core/constants'

import type { Color } from '@open-pencil/scene-graph/primitives'

import { PRESENCE_PALETTE } from '@/theme/forevector/presence/palette'

/**
 * The collaboration namespace. It names the shared document format and how peers send it, so
 * builds that sync the layer tree or variables differently, or encode what they send
 * differently, never join each other's rooms; change it with either.
 */
export const COLLAB_APP_ID = 'openpencil/8'

// 32 base36 characters provide roughly 165 bits of entropy. The room ID is a
// bearer credential and must resist offline enumeration from public signaling topics.
export const ROOM_ID_LENGTH = 32
export const ROOM_ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789'
/** How long a room tab tries to reach the service that introduces peers before saying it cannot. */
export const ROOM_UNREACHABLE_MS = 20_000
/** How often a room tab rechecks its connection while it waits for the file. */
export const ROOM_STATUS_TICK_MS = 500

// Forevector: the web app is served at tomadora.com; this build never sends anyone to openpencil.dev.
export const WEB_APP_ORIGIN = 'https://tomadora.com'
/**
 * The privacy page: every request the app makes, and every usage event and field. Forevector:
 * upstream's is on openpencil.dev, which this build never links to, so there is none yet.
 */
export const PRIVACY_URL: string | undefined = undefined
/**
 * The hosted OpenPencil Cloud server, offered first when connecting. An official deployment's own
 * editor build names that deployment, such as staging.
 */
export const OFFICIAL_CLOUD_URL =
  (typeof __OPENPENCIL_OFFICIAL_CLOUD_URL__ === 'string' && __OPENPENCIL_OFFICIAL_CLOUD_URL__) ||
  // Forevector: tomadora.com, the shared coordination server, never upstream's.
  'https://tomadora.com'
/** Whether this is the editor a Cloud server serves on its own address (`bun run build:cloud`). */
/**
 * Forevector is self-hosted first: the editor lists only servers its people add (Settings → Cloud)
 * and never asks OpenPencil's official server whether it is open, at launch or otherwise.
 */
export const FOREVECTOR_SELF_HOSTED_ONLY = true

/**
 * Forevector: billing, plans, credits and seats, upstream's paid tiers. Off, nothing about them
 * shows or runs in the editor or a server's portal, whatever a server advertises. The code stays
 * for a later paid team plan (team file storage on the server is its first candidate).
 */
export const FOREVECTOR_BILLING: boolean = false

/** Forevector: the product's name, as its wordmark spells it in every language. */
export const FOREVECTOR_PRODUCT_NAME = 'Tomadora'

/** The team server this build connects to first, such as a company's own; empty when unset. */
export const FOREVECTOR_TEAM_SERVER_URL =
  (typeof __FOREVECTOR_TEAM_SERVER_URL__ === 'string' && __FOREVECTOR_TEAM_SERVER_URL__) || ''

export const IS_CLOUD_SITE =
  typeof __OPENPENCIL_CLOUD_SITE__ === 'boolean' && __OPENPENCIL_CLOUD_SITE__
/** Where the desktop app's installers are published. */
// Forevector: our releases, which installed apps also update from.
export const DESKTOP_DOWNLOAD_URL = 'https://github.com/MHASK/forevector/releases/latest'
export const NODE_DOWNLOAD_URL = 'https://nodejs.org/en/download'

/**
 * Published guides. Settings links each integration section to its guide with one "Learn more"
 * at the end of the section description; alerts link only to the fix, never to docs.
 *
 * Forevector: upstream's guides are on openpencil.dev, which this build never links to, and
 * Forevector publishes none yet, so every guide is undefined and its link is left out. Name the
 * origin of Forevector's own guides here to bring them back.
 */
const DOCS_ORIGIN: string | undefined = undefined
function guideURL(path: string): string | undefined {
  return DOCS_ORIGIN === undefined ? undefined : `${DOCS_ORIGIN}${path}`
}
export const MCP_SERVER_DOCS_URL = guideURL('/programmable/mcp-server')
/** The guide to OpenPencil Cloud, linked from the Cloud server's own pages. */
export const CLOUD_DOCS_URL = guideURL('/cloud/')
export const WEBMCP_DOCS_URL = guideURL('/programmable/mcp-server#webmcp')
export const MCP_CONNECTIONS_DOCS_URL = guideURL('/programmable/ai-chat#external-mcp-connections')
/** The Help menu's links: the guides, the shortcut reference, the community, and the source. */
export const DOCS_URL = guideURL('/getting-started')
export const KEYBOARD_SHORTCUTS_URL = guideURL('/reference/keyboard-shortcuts')
/** Where SF Symbols are offered and how to get them, for hosts that cannot draw them. */
export const SF_SYMBOLS_DOCS_URL = guideURL('/user-guide/icons#sf-symbols')
/**
 * Forevector: upstream's community is its own chat server, which this build never sends people
 * to, and Forevector runs none, so the community link is left out (`community` menu feature);
 * questions go to the repository's issues. Name a community here to bring it back.
 */
export const COMMUNITY_URL: string | undefined = undefined
// Forevector: our repository, which the releases below are published from.
export const REPOSITORY_URL = 'https://github.com/MHASK/forevector'
export const CODING_AGENTS_GUIDE_URL = guideURL('/programmable/coding-agents')
export const PI_GUIDE_URL = guideURL('/programmable/coding-agents#pi')

/** The published release page, with its full notes, for a desktop version. */
export function releaseNotesURL(version: string): string {
  return `${REPOSITORY_URL}/releases/tag/v${version}`
}

export function getShareURL(roomId: string): string {
  const base = IS_TAURI || !IS_BROWSER ? WEB_APP_ORIGIN : window.location.origin
  return `${base}/rooms/${roomId}`
}

/**
 * Forevector: people's colours in a room are the curated multiplayer palette, tuned to read on
 * both canvas themes (tokens/tomadora-controls.tokens.json `multiplayer.palette`).
 */
export const PEER_COLORS: Color[] = [...PRESENCE_PALETTE]

export {
  DEFAULT_SHAPE_FILL,
  DEFAULT_FRAME_FILL,
  ZOOM_DIVISOR,
  ZOOM_SCALE_MIN,
  ZOOM_SCALE_MAX
} from '@open-pencil/core/constants'

export const ASSET_GRID_THUMBNAIL_SIZE = 96
export const ASSET_LIST_THUMBNAIL_SIZE = 40
export const ASSET_THUMBNAIL_RENDER_SCALE = 2

export const HANDLE_SIZE = 6

export const HALF_FRAC = 3 / 7
export const HUD_TOP = 12 + 32 + 6 + 32 + 12

export const SWIPE_THRESHOLD = 30
export const SWIPE_VELOCITY_THRESHOLD = 500
export const DRAWER_SPRING_STIFFNESS = 800
export const DRAWER_SPRING_DAMPING = 50

export const ACTION_TOAST_DURATION = 800
export const DRAG_DEAD_ZONE = 4
export const PEN_CLOSE_THRESHOLD = 8
export const ROTATION_SNAP_DEGREES = 15
export const DEFAULT_TEXT_WIDTH = 200
export const DEFAULT_TEXT_HEIGHT = 24

/** How long a request waits unanswered before a notification says an agent needs you. */
export const AGENT_INPUT_NOTIFY_DELAY_MS = 6_000
