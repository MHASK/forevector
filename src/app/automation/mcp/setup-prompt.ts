import dedent from 'dedent'

import { APP_VERSION } from '@/app/runtime/version'

import type { MCPFailure } from './failure'

/** Reasons the person can fix by installing the MCP server at this app's version. */
export function needsMCPInstall(failure: MCPFailure): boolean {
  return failure.code === 'not-installed' || failure.code === 'outdated'
}

/**
 * Markdown to paste into the agent the person connects over MCP, asking it to help when the app
 * cannot start the server that matches it. Written for the agent, so it stays in English.
 *
 * Forevector: the desktop app ships its MCP server (`desktop/src/host/bundled.rs`), so the fix is
 * the app's own release, not a package to install.
 */
export function mcpServerSetupPrompt(failure: MCPFailure): string {
  const found =
    failure.code === 'outdated'
      ? `Tomadora found MCP server version ${failure.detail ?? 'an older version'}, which does not match the app.`
      : 'Tomadora could not find the MCP server it comes with.'
  return dedent`
    Help me get Tomadora's MCP server running so you can work on my designs in Tomadora, an open-source design editor. Tomadora's desktop app comes with its MCP server, at the app's own version (${APP_VERSION}), so there is nothing to install for it. ${found}

    Please do this for me:

    1. Find out whether I run a released Tomadora desktop app, and whether it is the latest one. A build made from source does not include the server. If mine is older or incomplete, tell me to update it (Tomadora's menu → Check for updates…) or to install the latest release again.
    2. Then tell me to open Tomadora's Settings → AI → "Connect a terminal agent", which connects you to the app's server.

    Then tell me what you found. I will press "Restart MCP server" in Tomadora's Settings → MCP afterwards.
  `
}
