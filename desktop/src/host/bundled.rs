//! Forevector: programs the app ships beside its own executable, which start in place of the
//! command a package manager installs. A release bundles Tomadora's MCP server this way
//! (`tools/release/release-packages/src/forevector/mcp-server.ts`), so the app runs it with nothing
//! installed; a build without it, such as `cargo build` makes, finds the installed command on the
//! PATH as before.

use std::path::{Path, PathBuf};

/// Tomadora's MCP server as a release bundles it: `packages/mcp`'s HTTP server compiled into one
/// executable (`MCP_SERVER_NAME` in `mcp-server.ts`).
pub const MCP_SERVER: &str = "tomadora-mcp";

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
