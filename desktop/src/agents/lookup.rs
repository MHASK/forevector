use std::collections::BTreeMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

// Only inspect known executables. Discovery never launches an agent or reads credentials; it
// runs only npm, and only to ask where it installs. Onnich's own companions are not among them:
// they start only from beside the app (`crate::host::bundled`).
const EXECUTABLES: &[&str] = &[
    "claude",
    "claude-agent-acp",
    "codex",
    "codex-acp",
    "gemini",
    "agy",
    "cursor-agent",
    "grok",
    "npm",
];

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentLookup {
    executables: BTreeMap<String, Option<String>>,
    /// Onnich's MCP server as this build bundles it; `None` in a build without it.
    mcp_server: Option<String>,
    /// Pi's harness companion as this build bundles it; `None` while no release ships it.
    harness: Option<String>,
    /// Whether this user can write npm's global package folder; `None` without npm or when npm
    /// does not say where it is. A distribution's Node usually needs administrator rights there.
    npm_global_writable: Option<bool>,
    search_path: String,
}

/// Long enough for a cold Node start, short enough that an npm which hangs cannot hold up setup.
const PROBE_TIMEOUT: Duration = Duration::from_secs(5);

/// Runs a discovered program without a window and returns what it printed, or `None` when it
/// fails to start or outlives `timeout`.
fn run_for_output(
    executable: &Path,
    args: &[&str],
    search_path: &str,
    timeout: Duration,
) -> Option<String> {
    let mut command = Command::new(executable);
    crate::system::env::use_host_env(&mut command)
        .args(args)
        .env("PATH", search_path)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = command.spawn().ok()?;
    let deadline = Instant::now() + timeout;
    while child.try_wait().ok()?.is_none() {
        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            return None;
        }
        std::thread::sleep(Duration::from_millis(25));
    }
    let mut output = String::new();
    child.stdout.take()?.read_to_string(&mut output).ok()?;
    Some(output)
}

/// The folder `npm install --global` writes packages into, below the prefix npm reports.
fn npm_global_packages(prefix: &Path) -> PathBuf {
    if cfg!(windows) {
        prefix.join("node_modules")
    } else {
        prefix.join("lib").join("node_modules")
    }
}

/// The closest folder that exists at or above `path`. npm creates the missing ones, so writing
/// there is what decides whether an install can succeed.
fn nearest_existing(path: &Path) -> Option<&Path> {
    path.ancestors().find(|dir| dir.is_dir())
}

/// Whether this process can create files in `dir`, checked by creating and removing one, since
/// permission bits alone do not account for ownership, ACLs, or read-only mounts.
fn can_write(dir: &Path) -> bool {
    // The probe carries the product's name.
    let probe = dir.join(format!(".tomadora-write-check-{}", std::process::id()));
    match std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&probe)
    {
        Ok(_) => {
            let _ = std::fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

fn npm_global_writable(npm: &Path, search_path: &str, timeout: Duration) -> Option<bool> {
    let output = run_for_output(npm, &["prefix", "--global"], search_path, timeout)?;
    let prefix = output.lines().next()?.trim();
    if prefix.is_empty() {
        return None;
    }
    Some(can_write(nearest_existing(&npm_global_packages(
        Path::new(prefix),
    ))?))
}

fn lookup_with(
    search_path: String,
    bundled: impl Fn(&str) -> Option<PathBuf>,
    resolve: impl Fn(&str) -> Option<PathBuf>,
    npm_writable: impl Fn(&Path) -> Option<bool>,
) -> AgentLookup {
    let shipped = |name: &str| bundled(name).map(|path| path.to_string_lossy().into_owned());
    let resolved: BTreeMap<&str, Option<PathBuf>> = EXECUTABLES
        .iter()
        .map(|command| (*command, resolve(command)))
        .collect();
    let npm_global_writable = resolved
        .get("npm")
        .cloned()
        .flatten()
        .and_then(|npm| npm_writable(&npm));
    AgentLookup {
        mcp_server: shipped(crate::host::bundled::MCP_SERVER),
        harness: shipped(crate::host::bundled::HARNESS),
        npm_global_writable,
        executables: resolved
            .iter()
            .map(|(command, path)| {
                (
                    (*command).to_owned(),
                    path.as_ref()
                        .map(|path| path.to_string_lossy().into_owned()),
                )
            })
            .collect(),
        search_path,
    }
}

/// Why the agents could not be found, as the chat shows it.
#[derive(Debug, thiserror::Error, serde_with::SerializeDisplay)]
pub enum LookupError {
    #[error("Could not discover local agents.")]
    Discovering,
}

#[tauri::command]
pub async fn agent_lookup() -> Result<AgentLookup, LookupError> {
    tauri::async_runtime::spawn_blocking(|| {
        // Outside the AppImage's own folders, so a found program runs as from a terminal.
        let current = crate::system::env::host_path();
        let search_path = super::path::augment_path(&current, &super::path::candidate_dirs());
        let cwd = std::env::current_dir().unwrap_or_else(|_| Path::new("/").to_path_buf());
        lookup_with(
            search_path.clone(),
            crate::host::bundled::program,
            |command| which::which_in(command, Some(&search_path), &cwd).ok(),
            |npm| npm_global_writable(npm, &search_path, PROBE_TIMEOUT),
        )
    })
    .await
    .map_err(|_| LookupError::Discovering)
}

/// The folder coding agents start in (`crate::host::agent_workspace_dir`).
#[tauri::command]
pub fn agent_workspace(app: tauri::AppHandle) -> Result<String, String> {
    Ok(crate::host::agent_workspace_dir(&app)?
        .to_string_lossy()
        .into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reports_the_adapter_missing_when_only_the_agent_cli_is_installed() {
        let result = lookup_with(
            "/agents/bin".to_owned(),
            |name| {
                (name == crate::host::bundled::MCP_SERVER).then(|| PathBuf::from("/app/onnich-mcp"))
            },
            |command| match command {
                "claude" | "npm" => Some(PathBuf::from("/agents/bin").join(command)),
                _ => None,
            },
            |_| Some(false),
        );
        assert_eq!(result.npm_global_writable, Some(false));
        assert_eq!(
            result.executables["claude"],
            Some("/agents/bin/claude".to_owned())
        );
        assert_eq!(result.executables["claude-agent-acp"], None);
        assert_eq!(result.mcp_server, Some("/app/onnich-mcp".to_owned()));
        assert_eq!(result.harness, None);
    }

    #[test]
    fn takes_the_companions_only_from_the_app() {
        // A companion of the same name on the PATH is never looked up.
        let result = lookup_with(
            "/bin".to_owned(),
            |_| None,
            |command| Some(PathBuf::from(command)),
            |_| None,
        );
        assert_eq!(result.mcp_server, None);
        assert_eq!(result.harness, None);
        assert!(result
            .executables
            .keys()
            .all(|command| !command.contains("mcp") && !command.contains("harness")));
    }

    #[test]
    fn checks_npm_only_when_npm_is_found() {
        let result = lookup_with("/bin".to_owned(), |_| None, |_| None, |_| Some(true));
        assert_eq!(result.npm_global_writable, None);
    }

    #[test]
    fn probes_write_access_to_the_global_package_folder() {
        let home = tempfile::tempdir().expect("create prefix");
        let prefix = home.path().to_path_buf();
        let packages = if cfg!(windows) {
            prefix.join("node_modules")
        } else {
            prefix.join("lib").join("node_modules")
        };
        // A fresh user prefix has no package folder yet; npm creates it, so the prefix decides.
        assert_eq!(npm_global_packages(&prefix), packages);
        assert_eq!(nearest_existing(&packages), Some(prefix.as_path()));
        std::fs::create_dir_all(&packages).expect("create package folder");
        assert_eq!(nearest_existing(&packages), Some(packages.as_path()));
        assert!(can_write(&packages));
        // The probe leaves nothing behind.
        assert_eq!(
            std::fs::read_dir(&packages).expect("read folder").count(),
            0
        );
        assert!(!can_write(&prefix.join("missing")));
    }

    #[cfg(unix)]
    /// An executable script in a temporary directory, removed when the directory drops.
    fn script(name: &str, body: &str) -> (tempfile::TempDir, PathBuf) {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(name);
        std::fs::write(&path, format!("#!/bin/sh\n{body}\n")).unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
        (dir, path)
    }

    #[cfg(unix)]
    #[test]
    fn reads_what_a_program_prints() {
        let (_dir, prefix) = script("prefix", "echo /usr/local");
        let path = std::env::var("PATH").unwrap_or_default();
        assert_eq!(
            run_for_output(&prefix, &[], &path, PROBE_TIMEOUT),
            Some("/usr/local\n".to_owned())
        );
    }

    #[cfg(unix)]
    #[test]
    fn stops_a_program_that_keeps_running() {
        let (_dir, stuck) = script("stuck", "sleep 30");
        let path = std::env::var("PATH").unwrap_or_default();
        let started = Instant::now();
        assert_eq!(
            run_for_output(&stuck, &[], &path, Duration::from_millis(200)),
            None
        );
        assert!(started.elapsed() < Duration::from_secs(5));
    }
}
