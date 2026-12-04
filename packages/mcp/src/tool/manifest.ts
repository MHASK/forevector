import type { ToolCapability, ToolDef } from '@open-pencil/core/tools'
import { ALL_TOOLS, toolChangesDocument, isToolExposed } from '@open-pencil/core/tools'
import { appendAll } from '@open-pencil/std/arrays'

// Forevector: which line a document is on, read only (`#mcp/tool/branches/specs`).
import { branchToolDescriptors } from '#mcp/tool/branches/specs'
// Forevector: a file's design memory, read, and suggestions to it (`#mcp/tool/memory/specs`).
import { memoryToolDescriptors } from '#mcp/tool/memory/specs'
import type { ToolAvailability, ToolDescriptor, ToolEffect } from '#mcp/tool/metadata'
// Forevector: script layers, read, written and run again (`#mcp/tool/script/specs`).
import { scriptToolDescriptors } from '#mcp/tool/script/specs'
// Forevector: who works in a room and the frames agents hold (`#mcp/tool/teammates/specs`).
import { teammateToolDescriptors } from '#mcp/tool/teammates/specs'
// Forevector: Home's work tools, which the app runs (`#mcp/tool/work/specs`).
import { workToolDescriptors } from '#mcp/tool/work/specs'

export function coreToolEffect(def: ToolDef): ToolEffect {
  return toolChangesDocument(def) ? 'write' : 'read'
}

export function coreToolCapabilities(def: ToolDef): ToolCapability[] {
  return [...def.capabilities]
}

export function coreToolAvailability(def: ToolDef): ToolAvailability {
  return def.availability
}

function coreToolDescriptor(def: ToolDef): ToolDescriptor {
  return {
    name: def.name,
    description: def.description,
    effect: coreToolEffect(def),
    availability: coreToolAvailability(def),
    capabilities: coreToolCapabilities(def),
    enabled: true,
    documentKinds: def.documentKinds ? [...def.documentKinds] : null
  }
}

export function getMCPToolDefinitions() {
  return ALL_TOOLS.filter((def) => isToolExposed(def, 'mcp'))
}

export function createToolDescriptors(filesystemEnabled: boolean): ToolDescriptor[] {
  const descriptors = getMCPToolDefinitions().map(coreToolDescriptor)
  appendAll(descriptors, [
    {
      name: 'list_documents',
      description:
        'List open Tomadora documents/tabs with their IDs, file paths, current pages, pages, and the branch each tab is on.',
      effect: 'read',
      availability: 'default',
      capabilities: ['document:read'],
      enabled: true
    },
    {
      name: 'save_document',
      description:
        'Save the current document to a .fig file, a .jam file for a board, or a .deck file for slides. An optional path must stay inside the configured MCP root.',
      effect: 'write',
      availability: 'default',
      capabilities: ['document:read', 'filesystem:write'],
      enabled: true
    },
    ...(filesystemEnabled
      ? [
          {
            name: 'open_document',
            description:
              'Open a .fig, .jam, .deck, or .pen file from inside the configured MCP root.',
            effect: 'read',
            availability: 'filesystem',
            capabilities: ['filesystem:read', 'document:read'],
            enabled: true
          } satisfies ToolDescriptor,
          {
            name: 'list_recent_documents',
            description:
              'List recently opened design files inside the configured MCP root, newest first, with their paths, names, and when they were last opened. Reopen one with open_document.',
            effect: 'read',
            availability: 'filesystem',
            capabilities: ['filesystem:read'],
            enabled: true
          } satisfies ToolDescriptor,
          {
            name: 'create_document',
            description:
              'Create a new empty design, board, or slide deck, and save it to path when given, inside the configured MCP root. A .jam path makes a board and a .deck path a slide deck.',
            effect: 'write',
            availability: 'filesystem',
            capabilities: ['document:write', 'filesystem:write'],
            enabled: true
          } satisfies ToolDescriptor
        ]
      : []),
    {
      name: 'close_document',
      description:
        'Close an open document tab. With unsaved changes it fails unless unsaved is "save" or "discard"; it never prompts in the app.',
      effect: 'write',
      availability: 'default',
      capabilities: ['document:write', 'filesystem:write'],
      enabled: true
    },
    {
      name: 'activate_document',
      // Forevector: an agent never moves the person's tab or page; it works there on its own.
      description:
        "Work on an open document from now on, and on one of its pages when page_id names it: calls that name no page go there. The person's own tab and page stay as they are; they see you there and can follow you.",
      effect: 'read',
      availability: 'default',
      capabilities: ['document:read'],
      enabled: true
    },
    {
      // Forevector: an agent's HTML as editable layers (`#mcp/tool/html`).
      name: 'import_html',
      description:
        'Import an HTML page as editable layers: the app lays it out as a browser does (CSS, flexbox, ' +
        'grid, fonts, inline SVG) at width × height (1440 × 900 by default) and adds the layers in one ' +
        'frame that size, named after name or the page’s <title>. Flex containers become auto layout. ' +
        'Without x and y the frame goes to the right of what the page holds. The HTML is not kept: ' +
        'edit the layers afterwards. Scripts in html do not run. Pass url instead of html to import a ' +
        'public web page: the app fetches it and the stylesheets, pictures and fonts it links, read ' +
        'against its address; addresses on this computer or its network are refused. In the desktop ' +
        'app the page’s scripts run first in a hidden window held to public addresses, so a page ' +
        'its scripts build imports as it shows; the web app reads only the HTML the site sends.',
      effect: 'write',
      availability: 'default',
      capabilities: ['document:write'],
      enabled: true
    },
    {
      name: 'undo',
      description:
        "Undo the newest change made through MCP or the CLI in a document. Fails if the newest change was made in the editor, so the user's work is never reverted.",
      effect: 'write',
      availability: 'default',
      capabilities: ['document:write'],
      enabled: true
    },
    {
      name: 'redo',
      description:
        'Redo the newest change undone through MCP or the CLI. Fails if the newest undone change was made in the editor.',
      effect: 'write',
      availability: 'default',
      capabilities: ['document:write'],
      enabled: true
    },
    {
      name: 'get_settings',
      description:
        'Read editor settings: appearance (theme, language, animations, accent color), snapping, canvas rendering, recovery, AI chat, and design check preferences.',
      effect: 'read',
      availability: 'default',
      capabilities: ['settings:read'],
      enabled: true
    },
    {
      name: 'update_settings',
      description:
        'Change editor settings with a partial object shaped like get_settings output. Returns the applied patch. Credentials, models, MCP connections, storage, and tool access are not exposed.',
      effect: 'write',
      availability: 'default',
      capabilities: ['settings:write'],
      enabled: true
    },
    {
      name: 'get_codegen_prompt',
      description:
        'Get design-to-code generation guidelines. Call before generating frontend code.',
      effect: 'read',
      availability: 'default',
      capabilities: [],
      enabled: true
    },
    ...workToolDescriptors(),
    ...branchToolDescriptors(),
    ...memoryToolDescriptors(),
    ...teammateToolDescriptors(),
    ...scriptToolDescriptors()
  ])
  return descriptors
}
