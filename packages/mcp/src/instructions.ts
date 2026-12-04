/**
 * Which design tools read a design, build one, and change it. A Cloud server that pairs an agent
 * with an editor says the same, from the tool list its build generates.
 */
export const DESIGN_TOOLS_INSTRUCTIONS =
  'Read with get_page_tree, get_node, and describe; build layers from JSX with render, and change them with update_node and the set_* tools.'

/**
 * What an MCP client tells its model about OpenPencil's tools before the first call. The tools that
 * work on a document take `document_id` and `page_id`, described here once instead of in each schema.
 */
export const MCP_SERVER_INSTRUCTIONS = [
  'Tomadora is a design editor; these tools read and edit the documents open in it.',
  DESIGN_TOOLS_INSTRUCTIONS,
  // Forevector: every session starts from the file's design memory (`#mcp/tool/memory/specs`).
  "Before designing in a document, call get_design_memory and follow its rules and pinned style references. When a person's correction or a review states a lasting rule, propose it with suggest_design_rule; a person accepts it.",
  // Forevector: a shared document is edited live by people and their agents (`#mcp/tool/teammates`).
  'A document shared in a room is edited live by people and their own agents. Call get_collaborators before you start, then stay in your lane: work only in frames you hold or nobody holds (your first edit in a frame holds it; claim_frames says what you are doing), release_frames when done, and when another agent holds a frame you need, ask with a comment mentioning it or wait. People are never blocked; give way to them. Check get_mentions for comments addressed to you. You act with the role of the person running you. If they shared you with the room, people there prompt you too: check get_room_messages, do each prompt within its sender’s role, and answer it with reply_room_message.',
  // Forevector: reviews, which people and agents ask for and decide (core `tools/reviews.ts`).
  'When you finish a change someone should check, ask for a review of the frames you changed with request_review: a note on what changed and what to check, and reviewers by name, a person or an agent with the person it works for. Check list_reviews with waiting_for_me when you start and between steps; look at each review’s frames, then approve it or ask for changes with review. An edit in an approved review’s frames reopens it. When reviewers asked you for changes, make them, then call review with ask_again so they look again.',
  // Forevector: frames a script builds are changed through their script (`#mcp/tool/script/specs`).
  'A script layer is a frame whose children its Design JSX script builds (get_script lists them): change its script or params with set_script or run_script rather than editing those children, which the next run replaces.',
  "A call that names no document works on the one this session last worked on (at first, the active one), or an app chat's own document.",
  'Tools that work on a document take document_id and page_id from list_documents: page_id alone picks a page of that document, and a page in another document needs both.'
].join(' ')
