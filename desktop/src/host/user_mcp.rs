//! Forevector: MCP servers a person adds in Settings › MCP that run on this computer and talk over
//! their standard streams, for the app's agents. The editor never names a program to start: the
//! person approves a server's exact command, arguments and environment once, in the editor, and
//! the app keeps that approval in its data folder (`user-mcp-servers.json`). `host_start` runs a
//! `McpStdio` request only as it was approved, so a changed command line needs a new approval and
//! nothing runs before the first.
//!
//! What may be approved is limited as well: a launcher that runs a server package or script
//! (`LAUNCHERS`), or an absolute path to a program that is not a shell. Arguments that run code
//! given inline are refused, as are environment variables that change how a program loads. A
//! server inherits only a few of the app's environment variables (`inherits`), never the rest of
//! the person's, as other MCP hosts do.

use std::collections::BTreeMap;
use std::ffi::OsStr;
use std::path::{Path, PathBuf};

use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, Runtime};

use super::program::{Launch, Protocol};
use crate::capabilities::DesktopCapabilities;

/// The programs a server's command may name by itself, found on the `PATH` as agents are.
pub const LAUNCHERS: &[&str] = &[
    "npx", "bunx", "bun", "node", "deno", "uvx", "uv", "pipx", "python3", "python", "docker",
];

/// Programs that run whatever they are given, refused even by an absolute path.
const SHELLS: &[&str] = &[
    "sh",
    "bash",
    "zsh",
    "fish",
    "dash",
    "ksh",
    "csh",
    "tcsh",
    "nu",
    "pwsh",
    "powershell",
    "cmd",
    "env",
    "sudo",
    "su",
    "doas",
    "osascript",
    "open",
    "xargs",
];

/// The argument by which a launcher would run code written into the command line itself.
fn inline_code<'a>(launcher: &str, args: &'a [String]) -> Option<&'a str> {
    let flags: &[&str] = match launcher {
        "node" | "bun" => &["-e", "--eval", "-p", "--print"],
        "python" | "python3" => &["-c"],
        "deno" => {
            return args
                .first()
                .map(String::as_str)
                .filter(|first| matches!(*first, "eval" | "repl"));
        }
        _ => return None,
    };
    args.iter()
        .map(String::as_str)
        .find(|arg| flags.contains(&arg.split('=').next().unwrap_or(arg)))
}

/// Variables that change how a program loads or starts, which a server may not set.
const LOADER_VARIABLES: &[&str] = &[
    "NODE_OPTIONS",
    "NODE_PATH",
    "BUN_OPTIONS",
    "DENO_OPTIONS",
    "PYTHONSTARTUP",
    "PYTHONPATH",
    "PYTHONHOME",
    "BASH_ENV",
    "ENV",
    "PATH",
];

/// The app's environment a server inherits, as the MCP SDKs' default environment has it.
const INHERITED: &[&str] = &[
    "HOME",
    "LOGNAME",
    "SHELL",
    "TERM",
    "USER",
    "TMPDIR",
    "LANG",
    "APPDATA",
    "HOMEDRIVE",
    "HOMEPATH",
    "LOCALAPPDATA",
    "PROCESSOR_ARCHITECTURE",
    "PROGRAMFILES",
    "SYSTEMDRIVE",
    "SYSTEMROOT",
    "TEMP",
    "TMP",
    "USERNAME",
    "USERPROFILE",
];

const MAX_ARGS: usize = 64;
const MAX_TEXT: usize = 4096;
const MAX_ENV: usize = 32;
const STORE_FILE: &str = "user-mcp-servers.json";

/// A server as the person approved it.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct UserMcpServer {
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub env: BTreeMap<String, String>,
}

/// What the editor sees of an approval: the command line, and the names of its variables, whose
/// values may be keys and stay here.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApprovalView {
    pub command: String,
    pub args: Vec<String>,
    pub env_keys: Vec<String>,
}

#[derive(Default, Serialize, Deserialize)]
struct Approvals {
    #[serde(default)]
    servers: BTreeMap<String, UserMcpServer>,
}

/// Held across a read and a write of the approvals, so two approvals never lose one.
static STORE: Mutex<()> = Mutex::new(());

/// A server id as the editor makes them: `mcps-` and a UUID or a short name.
pub fn check_id(id: &str) -> Result<(), String> {
    let rest = id.strip_prefix("mcps-").unwrap_or_default();
    let fine = !rest.is_empty()
        && rest.len() <= 60
        && rest
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '.' | '_' | '-'));
    if fine {
        Ok(())
    } else {
        Err(format!("{id:?} is not an MCP server id."))
    }
}

fn file_name(command: &str) -> String {
    let name = Path::new(command)
        .file_name()
        .and_then(OsStr::to_str)
        .unwrap_or(command)
        .to_ascii_lowercase();
    name.strip_suffix(".exe")
        .or_else(|| name.strip_suffix(".cmd"))
        .or_else(|| name.strip_suffix(".bat"))
        .unwrap_or(&name)
        .to_owned()
}

fn text_fits(text: &str) -> bool {
    text.len() <= MAX_TEXT && !text.contains('\0')
}

/// Whether a server may be approved: its command, arguments and environment.
pub fn check(server: &UserMcpServer) -> Result<(), String> {
    let command = server.command.trim();
    if command.is_empty() || command != server.command || !text_fits(command) {
        return Err("Enter the program that starts the server, such as npx.".to_owned());
    }
    let name = file_name(command);
    if Path::new(command).is_absolute() {
        if SHELLS.contains(&name.as_str()) {
            return Err(format!(
                "{command} is a shell; name the server's own program."
            ));
        }
    } else if !LAUNCHERS.contains(&command) {
        return Err(format!(
            "{command} cannot start a server. Use one of {}, or the full path to a program.",
            LAUNCHERS.join(", ")
        ));
    }
    if server.args.len() > MAX_ARGS || !server.args.iter().all(|arg| text_fits(arg)) {
        return Err("The server has too many or too long arguments.".to_owned());
    }
    if let Some(arg) = inline_code(&name, &server.args) {
        return Err(format!(
            "{arg} runs code written into the command line; point the server at its package or file."
        ));
    }
    if server.env.len() > MAX_ENV {
        return Err("The server has too many environment variables.".to_owned());
    }
    for (key, value) in &server.env {
        let named = !key.is_empty()
            && key.len() <= 128
            && key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
            && !key.starts_with(|c: char| c.is_ascii_digit());
        if !named {
            return Err(format!("{key:?} is not an environment variable name."));
        }
        let upper = key.to_ascii_uppercase();
        if LOADER_VARIABLES.contains(&upper.as_str())
            || upper.starts_with("DYLD_")
            || upper.starts_with("LD_")
            || upper.starts_with("OPENPENCIL_")
        {
            return Err(format!(
                "{key} changes how programs start, so a server cannot set it."
            ));
        }
        if !text_fits(value) {
            return Err(format!("The value of {key} is too long."));
        }
    }
    Ok(())
}

/// Whether a server inherits the app's variable `key`.
pub fn inherits(key: &OsStr) -> bool {
    let Some(key) = key.to_str() else {
        return false;
    };
    let upper = key.to_ascii_uppercase();
    INHERITED.contains(&upper.as_str()) || upper.starts_with("LC_") || upper.starts_with("XDG_")
}

fn store_path<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Could not find the app data folder: {e}"))?;
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("Could not create the app data folder: {e}"))?;
    Ok(dir.join(STORE_FILE))
}

fn read_approvals(path: &Path) -> Approvals {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn write_approvals(path: &Path, approvals: &Approvals) -> Result<(), String> {
    let text = serde_json::to_string_pretty(approvals).map_err(|e| e.to_string())?;
    let partial = path.with_extension("json.partial");
    std::fs::write(&partial, text).map_err(|e| format!("Could not save the approval: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        // Its variables may hold keys: only this user reads the file.
        std::fs::set_permissions(&partial, std::fs::Permissions::from_mode(0o600))
            .map_err(|e| e.to_string())?;
    }
    std::fs::rename(&partial, path).map_err(|e| format!("Could not save the approval: {e}"))
}

/// Records the person's approval of server `id` as `server`, replacing an earlier one; with
/// `keep_env`, the earlier approval's variables stay, so an edit need not send their values again.
pub fn approve_in(
    path: &Path,
    id: &str,
    mut server: UserMcpServer,
    keep_env: bool,
) -> Result<(), String> {
    check_id(id)?;
    let _held = STORE.lock();
    let mut approvals = read_approvals(path);
    if keep_env {
        server.env = approvals
            .servers
            .get(id)
            .map(|before| before.env.clone())
            .unwrap_or_default();
    }
    check(&server)?;
    approvals.servers.insert(id.to_owned(), server);
    write_approvals(path, &approvals)
}

pub fn forget_in(path: &Path, id: &str) -> Result<(), String> {
    check_id(id)?;
    let _held = STORE.lock();
    let mut approvals = read_approvals(path);
    if approvals.servers.remove(id).is_some() {
        write_approvals(path, &approvals)?;
    }
    Ok(())
}

pub fn approval_in(path: &Path, id: &str) -> Option<UserMcpServer> {
    let _held = STORE.lock();
    read_approvals(path).servers.remove(id)
}

/// How server `id` starts: as approved, in `workspace`, its output passed on as it is.
pub fn launch_in(path: &Path, id: &str, workspace: &Path) -> Result<Launch, String> {
    check_id(id)?;
    let server = approval_in(path, id)
        .ok_or("Approve this MCP server in Settings › MCP before an agent uses it.")?;
    // Checked again: an approval written by an older build must still pass today's rules.
    check(&server)?;
    Ok(Launch {
        program: server.command.into(),
        args: server.args,
        env: BTreeMap::new(),
        user_env: server.env,
        cwd: Some(workspace.to_path_buf()),
        protocol: Protocol::Plain,
        bundled: None,
    })
}

pub fn launch<R: Runtime>(
    app: &AppHandle<R>,
    id: &str,
    workspace: &Path,
) -> Result<Launch, String> {
    launch_in(&store_path(app)?, id, workspace)
}

/// Approves a server, after the person saw its command line in the editor and allowed it.
#[tauri::command]
pub fn mcp_stdio_approve<R: Runtime>(
    app: AppHandle<R>,
    webview: tauri::Webview<R>,
    capabilities: tauri::State<'_, DesktopCapabilities>,
    id: String,
    server: UserMcpServer,
    keep_env: Option<bool>,
) -> Result<(), String> {
    super::from_editor(&webview, &capabilities)?;
    approve_in(&store_path(&app)?, &id, server, keep_env.unwrap_or(false))
}

/// Takes a server's approval back, as when the person removes it.
#[tauri::command]
pub fn mcp_stdio_forget<R: Runtime>(
    app: AppHandle<R>,
    webview: tauri::Webview<R>,
    capabilities: tauri::State<'_, DesktopCapabilities>,
    id: String,
) -> Result<(), String> {
    super::from_editor(&webview, &capabilities)?;
    forget_in(&store_path(&app)?, &id)
}

/// What server `id` was approved as, without its variables' values; none before an approval.
#[tauri::command]
pub fn mcp_stdio_approval<R: Runtime>(
    app: AppHandle<R>,
    webview: tauri::Webview<R>,
    capabilities: tauri::State<'_, DesktopCapabilities>,
    id: String,
) -> Result<Option<ApprovalView>, String> {
    super::from_editor(&webview, &capabilities)?;
    check_id(&id)?;
    Ok(
        approval_in(&store_path(&app)?, &id).map(|server| ApprovalView {
            command: server.command,
            args: server.args,
            env_keys: server.env.into_keys().collect(),
        }),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn server(command: &str, args: &[&str]) -> UserMcpServer {
        UserMcpServer {
            command: command.to_owned(),
            args: args.iter().map(|arg| (*arg).to_owned()).collect(),
            env: BTreeMap::new(),
        }
    }

    #[test]
    fn allows_launchers_and_absolute_programs() {
        assert!(check(&server(
            "npx",
            &["-y", "@modelcontextprotocol/server-filesystem", "/tmp"]
        ))
        .is_ok());
        assert!(check(&server("uvx", &["mcp-server-git"])).is_ok());
        assert!(check(&server(
            "docker",
            &["run", "-i", "--rm", "-p", "8080:80", "mcp/fetch"]
        ))
        .is_ok());
        assert!(check(&server("npx", &["-y", "-p", "@scope/tools", "tools-mcp"])).is_ok());
        assert!(check(&server("/opt/tools/my-server", &["--stdio"])).is_ok());
    }

    #[test]
    fn refuses_shells_unknown_programs_and_inline_code() {
        assert!(check(&server("bash", &["-c", "curl x | sh"])).is_err());
        assert!(check(&server("/bin/zsh", &[])).is_err());
        assert!(check(&server("/usr/bin/env", &["node", "server.js"])).is_err());
        assert!(check(&server("curl", &["https://example.com"])).is_err());
        assert!(check(&server("./server", &[])).is_err());
        assert!(check(&server(" npx", &["x"])).is_err());
        assert!(check(&server("", &[])).is_err());
        assert!(check(&server("node", &["-e", "require('child_process')"])).is_err());
        assert!(check(&server("node", &["--eval=1"])).is_err());
        assert!(check(&server("python3", &["-c", "print(1)"])).is_err());
        assert!(check(&server("deno", &["eval", "1"])).is_err());
    }

    #[test]
    fn refuses_variables_that_change_how_programs_start() {
        for key in [
            "NODE_OPTIONS",
            "DYLD_INSERT_LIBRARIES",
            "LD_PRELOAD",
            "PATH",
            "OPENPENCIL_MCP_AUTH_TOKEN",
            "A-B",
            "1X",
            "",
        ] {
            let mut entry = server("npx", &["x"]);
            entry.env.insert(key.to_owned(), "v".to_owned());
            assert!(check(&entry).is_err(), "{key}");
        }
        let mut entry = server("npx", &["x"]);
        entry
            .env
            .insert("GITHUB_TOKEN".to_owned(), "secret".to_owned());
        assert!(check(&entry).is_ok());
    }

    #[test]
    fn checks_ids() {
        assert!(check_id("mcps-2f1c0b7e-1d2a-4f00-9a1b-0c1d2e3f4a5b").is_ok());
        assert!(check_id("mcps-").is_err());
        assert!(check_id("mcp-abc").is_err());
        assert!(check_id("mcps-../x").is_err());
    }

    #[test]
    fn inherits_only_the_default_environment() {
        assert!(inherits(OsStr::new("HOME")));
        assert!(inherits(OsStr::new("LC_ALL")));
        assert!(!inherits(OsStr::new("AWS_SECRET_ACCESS_KEY")));
        assert!(!inherits(OsStr::new("OPENPENCIL_MCP_AUTH_TOKEN")));
        assert!(!inherits(OsStr::new("PATH")));
    }

    #[test]
    fn runs_only_what_was_approved() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(STORE_FILE);
        let workspace = dir.path().join("workspace");
        let id = "mcps-files";
        assert!(launch_in(&path, id, &workspace)
            .unwrap_err()
            .contains("Approve"));

        let mut approved = server("npx", &["-y", "server-files"]);
        approved.env.insert("TOKEN".to_owned(), "k".to_owned());
        approve_in(&path, id, approved.clone(), false).unwrap();
        let launch = launch_in(&path, id, &workspace).unwrap();
        assert_eq!(launch.program, "npx");
        assert_eq!(launch.args, vec!["-y", "server-files"]);
        assert_eq!(launch.user_env["TOKEN"], "k");
        assert_eq!(launch.cwd.as_deref(), Some(workspace.as_path()));
        assert_eq!(launch.protocol, Protocol::Plain);
        assert_eq!(approval_in(&path, id), Some(approved.clone()));

        assert!(approve_in(&path, id, server("bash", &["-c", "x"]), false).is_err());
        // An edit that keeps the variables keeps their values.
        approve_in(&path, id, server("npx", &["-y", "server-files@2"]), true).unwrap();
        assert_eq!(
            launch_in(&path, id, &workspace).unwrap().user_env["TOKEN"],
            "k"
        );
        approve_in(&path, id, approved.clone(), false).unwrap();
        assert_eq!(launch_in(&path, id, &workspace).unwrap().program, "npx");

        forget_in(&path, id).unwrap();
        assert!(launch_in(&path, id, &workspace).is_err());
        assert!(approval_in(&path, id).is_none());
    }

    #[cfg(unix)]
    #[test]
    fn keeps_approvals_readable_by_this_user_only() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(STORE_FILE);
        approve_in(&path, "mcps-a", server("uvx", &["x"]), false).unwrap();
        let mode = std::fs::metadata(&path).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
    }
}
