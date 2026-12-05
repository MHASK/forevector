// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `Onnich mcp` connects an MCP client to the running app and opens no window.
    if let Some(status) = onnich_lib::mcp_stdio::run_from_args() {
        std::process::exit(status);
    }
    onnich_lib::run();
}
