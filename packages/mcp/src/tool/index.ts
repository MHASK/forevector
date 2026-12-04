export { DESIGN_TOOLS_INSTRUCTIONS } from '#mcp/instructions'
export { mcpClientToken } from './client-token'
export * from './metadata'
export { createToolDescriptors, getMCPToolDefinitions } from './manifest'
export { isToolEnabled, serializeDisabledTools } from './policy'
export { toolInputSchema } from './schema'
export {
  MCP_TOOL_SCOPES,
  SELECTION_SCOPE_TOOLS,
  isSelectionScopeTool,
  narrowestScope,
  SELECTION_SCOPE_FILE_OUTPUT_ERROR,
  parseToolScope,
  type MCPToolScope
} from './scope'
// Forevector: Home's work tools, which the app keeps equal to its own (`#mcp/tool/work/specs`).
export { TASK_TOOL_SPECS, WORK_TOOL_SPECS } from './work/specs'
// Forevector: the design memory's tools, whose suggesting the app's own agent keeps equal.
export { MEMORY_TOOLS } from './memory/specs'
// Forevector: the script layer tools, whose limits the app keeps equal to its own.
export { SCRIPT_PARAMS_MAX, SCRIPT_SOURCE_MAX, SCRIPT_TOOLS } from './script/specs'
