//! Programs the app ships beside its own executable, which start only from there: the app never
//! looks for them on the PATH, so a package of the same name installed there never runs in their
//! place. A release bundles Onnich's MCP server this way
//! (`tools/release/release-packages/src/forevector/mcp-server.ts`), so the app runs it with nothing
//! installed; a build without it, such as `cargo build` makes, has no MCP server.

use std::path::{Path, PathBuf};

/// Onnich's MCP server as a release bundles it: `packages/mcp`'s HTTP server compiled into one
/// executable (`MCP_SERVER_NAME` in `mcp-server.ts`).
pub const MCP_SERVER: &str = "onnich-mcp";

/// Pi's harness companion (`packages/harness`), which no release bundles yet, so Pi does not
/// start; bundling it the way `MCP_SERVER` is brings Pi back.
pub const HARNESS: &str = "onnich-harness";

/// The bundled program `name` beside this executable: in `Contents/MacOS` of the macOS app, in the
/// install folder elsewhere, and in `target/<profile>`, where Tauri's build copies it. None when
/// this build does not ship it.
pub fn program(name: &str) -> Option<PathBuf> {
    let executable = std::env::current_exe().ok()?;
    program_in(executable.parent()?, name)
}

fn program_in(dir: &Path, name: &str) -> Option<PathBuf> {
    let path = dir.join(format!("{name}{}", std::env::consts::EXE_SUFFIX));
    path.is_file().then_some(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_a_program_only_where_the_app_ships_it() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(program_in(dir.path(), MCP_SERVER), None);
        let name = format!("{MCP_SERVER}{}", std::env::consts::EXE_SUFFIX);
        // A folder of that name is not a program.
        std::fs::create_dir(dir.path().join(&name)).unwrap();
        assert_eq!(program_in(dir.path(), MCP_SERVER), None);
        std::fs::remove_dir(dir.path().join(&name)).unwrap();
        std::fs::write(dir.path().join(&name), b"").unwrap();
        assert_eq!(
            program_in(dir.path(), MCP_SERVER),
            Some(dir.path().join(name))
        );
    }
}
