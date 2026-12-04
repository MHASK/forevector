import { cloudMCPResource } from '@open-pencil/cloud/contract'

/**
 * The name an agent gives the connection, which its tools appear under. Forevector: the product's
 * name, so an agent's tools read `mcp__tomadora__*`.
 */
export const SERVER_NAME = 'tomadora'

/** Forevector: the environment variable Codex reads the pairing token from. */
export const CODEX_TOKEN_VARIABLE = 'TOMADORA_MCP_TOKEN'

/**
 * What a person gives their agent to pair it with this browser: instructions it can follow on its own,
 * the Claude Code command, the configuration other MCP clients take, all naming the endpoint
 * and the pairing token, and Forevector: the Codex command, which reads the token from
 * `CODEX_TOKEN_VARIABLE` as Codex takes a bearer token only from the environment.
 */
export function agentPairingSetup(mcpURL: string, token: string) {
  const header = `Authorization: Bearer ${token}`
  return {
    instructions: [
      `Connect to Tomadora: add an MCP server named "${SERVER_NAME}" over Streamable HTTP at ${mcpURL}, sending the header "${header}".`,
      'Its tools work on the documents open in Tomadora in my browser, which I am watching. Start with list_documents, and create_document if none is open.'
    ].join(' '),
    claudeCode: `claude mcp add --transport http ${SERVER_NAME} ${mcpURL} --header "${header}"`,
    codex: [
      `export ${CODEX_TOKEN_VARIABLE}=${token}`,
      `codex mcp add ${SERVER_NAME} --url ${mcpURL} --bearer-token-env-var ${CODEX_TOKEN_VARIABLE}`
    ].join('\n'),
    config: JSON.stringify(
      {
        mcpServers: {
          [SERVER_NAME]: { url: mcpURL, headers: { Authorization: `Bearer ${token}` } }
        }
      },
      null,
      2
    )
  }
}

/** Adds the server to Claude Code with no token: the agent signs in, where the person may skip an account. */
export function agentSignInCommand(serverURL: string): string {
  return `claude mcp add --transport http ${SERVER_NAME} ${cloudMCPResource(serverURL)}`
}
