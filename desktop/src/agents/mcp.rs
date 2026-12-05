//! Finding the Onnich MCP server that agents connect to: the one a release bundles beside the
//! app's executable (`host::bundled`), and no other.

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpLookup {
    available: bool,
    path: Option<String>,
    /// The folder the server was looked for in, beside the app's executable, for diagnostics.
    searched: Vec<String>,
}

#[tauri::command]
pub fn mcp_lookup() -> McpLookup {
    let resolved = crate::host::bundled::program(crate::host::bundled::MCP_SERVER);
    let searched = std::env::current_exe()
        .ok()
        .and_then(|executable| executable.parent().map(|dir| dir.display().to_string()))
        .into_iter()
        .collect();
    McpLookup {
        available: resolved.is_some(),
        path: resolved.map(|path| path.display().to_string()),
        searched,
    }
}
