//! One-click connect, which adds Onnich's MCP server to another app's settings
//! (Settings › AI, "Connect a terminal agent"). The app reads the file, merges Onnich's entry
//! into it (`merge`), and hands the editor only the change, line by line, with other servers'
//! secrets masked (`diff`, `redact`): the file's own text never reaches the webview. It writes
//! once the person presses Connect: only to a fixed file of each app it knows, only when the file
//! is still what the preview read, and only when the change is Onnich's own server entry,
//! starting this app's own launcher (`mcp_stdio`), with every other setting as it was. The old
//! file is kept as a backup beside it, and the new one replaces it in one rename. Cursor needs no
//! file: it installs a server from a link of its own, which it confirms itself. Claude Code adds
//! the server with its own command (Run for me); this module only reads which of the server's old
//! names Claude Code holds this app's entry under, for Run for me to remove first.

mod diff;
mod merge;
mod redact;

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use diff::{config_diff, DiffRow};
use merge::{
    json_is_this_app, merge_claude_desktop, merge_codex, toml_is_this_app, MergeRefusal, Merged,
    ServerEntry,
};
use redact::{redact_json, redact_toml, Redacted};

/// The name the server is added under, as the copy commands add it.
const SERVER_NAME: &str = "onnich";
/// The names the server went by before. An entry under one of them that starts this app or
/// reaches its server gives way to `SERVER_NAME`; one that points anywhere else is left alone.
const OLD_SERVER_NAMES: [&str; 2] = ["tomadora", "open-pencil"];
/// The names this app's executable went by before (`[[bin]]` in `Cargo.toml`). An update keeps the
/// app's folder but renames its executable, so an entry an older build added starts one of these.
const OLD_EXECUTABLE_NAMES: [&str; 2] = ["Tomadora", "Forevector"];
/// Bound on a settings file read or written; these files are a few kilobytes.
const MAX_CONFIG_BYTES: usize = 1024 * 1024;
/// Bound on Claude Code's own settings file, which also keeps its history of projects.
const MAX_CLAUDE_CODE_BYTES: u64 = 64 * 1024 * 1024;
/// Cursor's MCP install link (`cursor.com/docs`, MCP install links).
const CURSOR_INSTALL_LINK: &str = "cursor://anysphere.cursor-deeplink/mcp/install";
/// Codex's per-server setting for whether its tools run without asking.
const CODEX_APPROVE_KEY: &str = "default_tools_approval_mode";

/// An app whose MCP settings the editor may change, each with one fixed file.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ConfigTarget {
    ClaudeDesktop,
    Codex,
}

/// Why a settings file was not read or written, as the editor shows it.
#[derive(Debug, thiserror::Error, serde_with::SerializeDisplay)]
pub enum ConnectError {
    #[error("Onnich could not find your home folder.")]
    NoHome,
    #[error("Onnich could not find its own program: {0}")]
    Launcher(String),
    #[error("The file is larger than a settings file should be.")]
    TooLarge,
    #[error("The file changed since the preview. Look at the change again.")]
    Changed,
    #[error("The file is not valid {0}, so Onnich left it alone.")]
    Malformed(&'static str),
    #[error("Onnich only adds its own server entry: {0}")]
    Refused(&'static str),
    #[error("{0}")]
    Io(String),
}

impl From<std::io::Error> for ConnectError {
    fn from(error: std::io::Error) -> Self {
        Self::Io(error.to_string())
    }
}

/// Where `target` keeps its MCP settings, from the home folder and the environment `var` reads.
fn config_path(target: ConfigTarget, home: &Path, var: impl Fn(&str) -> Option<String>) -> PathBuf {
    let absolute = |name: &str| {
        var(name)
            .map(PathBuf::from)
            .filter(|path| path.is_absolute())
    };
    match target {
        ConfigTarget::ClaudeDesktop => {
            let folder = if cfg!(target_os = "macos") {
                home.join("Library/Application Support")
            } else if cfg!(windows) {
                absolute("APPDATA").unwrap_or_else(|| home.join("AppData/Roaming"))
            } else {
                absolute("XDG_CONFIG_HOME").unwrap_or_else(|| home.join(".config"))
            };
            folder.join("Claude").join("claude_desktop_config.json")
        }
        ConfigTarget::Codex => absolute("CODEX_HOME")
            .unwrap_or_else(|| home.join(".codex"))
            .join("config.toml"),
    }
}

fn target_path(target: ConfigTarget) -> Result<PathBuf, ConnectError> {
    let home = std::env::home_dir().ok_or(ConnectError::NoHome)?;
    Ok(config_path(target, &home, |name| std::env::var(name).ok()))
}

/// This app's own program, which MCP clients start as `<program> mcp`.
fn launcher() -> Result<String, ConnectError> {
    std::env::current_exe()
        .map(|path| path.to_string_lossy().into_owned())
        .map_err(|error| ConnectError::Launcher(error.to_string()))
}

/// The file's text, or None when there is none.
fn read_text(path: &Path) -> Result<Option<String>, ConnectError> {
    let bytes = match fs::read(path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error.into()),
    };
    if bytes.len() > MAX_CONFIG_BYTES {
        return Err(ConnectError::TooLarge);
    }
    String::from_utf8(bytes)
        .map(Some)
        .map_err(|_| ConnectError::Malformed("text"))
}

/// What the launcher may be started with: `mcp`, and a port when Settings moved the server.
fn launcher_args(args: &[&str]) -> bool {
    match args {
        ["mcp"] => true,
        ["mcp", "--port", port] => port.parse::<u16>().is_ok_and(|port| port > 0),
        _ => false,
    }
}

const NOT_OURS: &str = "the server entry must start this Onnich's own launcher.";
const OTHERS_CHANGE: &str = "other settings in the file would change.";

/// Checks that `entry`, given as its keys, starts this app's launcher and holds nothing else.
fn check_entry<'a>(
    mut keys: impl Iterator<Item = &'a str>,
    command: Option<&str>,
    args: Option<Vec<&str>>,
    launcher: &str,
    allowed: &[&str],
) -> Result<(), ConnectError> {
    if !keys.all(|key| allowed.contains(&key)) || command != Some(launcher) {
        return Err(ConnectError::Refused(NOT_OURS));
    }
    match args {
        Some(args) if launcher_args(&args) => Ok(()),
        _ => Err(ConnectError::Refused(NOT_OURS)),
    }
}

/// Claude Desktop's settings without Onnich's entry, under either of its names, and without a
/// server list it left empty.
fn strip_json(config: &mut serde_json::Value, entry: &ServerEntry) {
    let Some(root) = config.as_object_mut() else {
        return;
    };
    let emptied = root
        .get_mut("mcpServers")
        .and_then(serde_json::Value::as_object_mut)
        .is_some_and(|servers| {
            servers.remove(SERVER_NAME);
            for old in OLD_SERVER_NAMES {
                if servers
                    .get(old)
                    .is_some_and(|server| json_is_this_app(server, entry))
                {
                    servers.remove(old);
                }
            }
            servers.is_empty()
        });
    if emptied {
        root.remove("mcpServers");
    }
}

/// Codex's settings without Onnich's table, under either of its names, and without a server
/// table it left empty.
fn strip_toml(config: &mut toml::Table, entry: &ServerEntry) {
    let emptied = config
        .get_mut("mcp_servers")
        .and_then(toml::Value::as_table_mut)
        .is_some_and(|servers| {
            servers.remove(SERVER_NAME);
            for old in OLD_SERVER_NAMES {
                if servers
                    .get(old)
                    .is_some_and(|server| toml_is_this_app(server, entry))
                {
                    servers.remove(old);
                }
            }
            servers.is_empty()
        });
    if emptied {
        config.remove("mcp_servers");
    }
}

/// The launcher's entry as the new file starts it, which says the port the app's server is on.
fn launcher_entry(launcher: &str, args: Option<&[&str]>) -> ServerEntry {
    ServerEntry {
        command: launcher.to_owned(),
        args: args
            .unwrap_or_default()
            .iter()
            .map(|arg| (*arg).to_owned())
            .collect(),
    }
}

/// Checks that going from `old` to `new` changes Onnich's own entry and nothing else; an entry
/// under one of the server's old names may go too, when it is this app's own.
fn check_change(
    target: ConfigTarget,
    old: Option<&str>,
    new: &str,
    launcher: &str,
) -> Result<(), ConnectError> {
    let old = old.filter(|text| !text.trim().is_empty());
    match target {
        ConfigTarget::ClaudeDesktop => {
            let parse = |text: &str| {
                serde_json::from_str::<serde_json::Value>(text)
                    .ok()
                    .filter(serde_json::Value::is_object)
                    .ok_or(ConnectError::Malformed("JSON"))
            };
            let mut before = old.map_or_else(|| Ok(serde_json::json!({})), parse)?;
            let mut after = parse(new)?;
            let entry = after
                .get("mcpServers")
                .and_then(|servers| servers.get(SERVER_NAME))
                .and_then(serde_json::Value::as_object)
                .ok_or(ConnectError::Refused(NOT_OURS))?;
            let args: Option<Vec<&str>> = entry
                .get("args")
                .and_then(serde_json::Value::as_array)
                .and_then(|args| args.iter().map(serde_json::Value::as_str).collect());
            let ours = launcher_entry(launcher, args.as_deref());
            check_entry(
                entry.keys().map(String::as_str),
                entry.get("command").and_then(serde_json::Value::as_str),
                args,
                launcher,
                &["command", "args"],
            )?;
            strip_json(&mut before, &ours);
            strip_json(&mut after, &ours);
            if before != after {
                return Err(ConnectError::Refused(OTHERS_CHANGE));
            }
        }
        ConfigTarget::Codex => {
            let parse = |text: &str| {
                text.parse::<toml::Table>()
                    .map_err(|_| ConnectError::Malformed("TOML"))
            };
            let mut before = old.map_or_else(|| Ok(toml::Table::new()), parse)?;
            let mut after = parse(new)?;
            let entry = after
                .get("mcp_servers")
                .and_then(|servers| servers.get(SERVER_NAME))
                .and_then(toml::Value::as_table)
                .ok_or(ConnectError::Refused(NOT_OURS))?;
            if entry
                .get(CODEX_APPROVE_KEY)
                .is_some_and(|mode| mode.as_str() != Some("approve"))
            {
                return Err(ConnectError::Refused(NOT_OURS));
            }
            let args: Option<Vec<&str>> = entry
                .get("args")
                .and_then(toml::Value::as_array)
                .and_then(|args| args.iter().map(toml::Value::as_str).collect());
            let ours = launcher_entry(launcher, args.as_deref());
            check_entry(
                entry.keys().map(String::as_str),
                entry.get("command").and_then(toml::Value::as_str),
                args,
                launcher,
                &["command", "args", CODEX_APPROVE_KEY],
            )?;
            strip_toml(&mut before, &ours);
            strip_toml(&mut after, &ours);
            if before != after {
                return Err(ConnectError::Refused(OTHERS_CHANGE));
            }
        }
    }
    Ok(())
}

/// A moment in UTC as `20261204-153000`, for a backup's name.
fn stamp(time: SystemTime) -> String {
    let seconds = time
        .duration_since(UNIX_EPOCH)
        .map_or(0, |since| since.as_secs());
    let (days, rest) = (seconds / 86_400, seconds % 86_400);
    // Howard Hinnant's days-to-civil, for days since 1970-01-01.
    let z = i64::try_from(days).unwrap_or(0) + 719_468;
    let era = z.div_euclid(146_097);
    let day_of_era = z.rem_euclid(146_097);
    let year_of_era =
        (day_of_era - day_of_era / 1460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_index = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * month_index + 2) / 5 + 1;
    let month = if month_index < 10 {
        month_index + 3
    } else {
        month_index - 9
    };
    let year = year_of_era + era * 400 + i64::from(month <= 2);
    format!(
        "{year:04}{month:02}{day:02}-{:02}{:02}{:02}",
        rest / 3600,
        rest % 3600 / 60,
        rest % 60
    )
}

/// A name beside `path` that is free, starting from `<name><suffix>`.
fn free_sibling(path: &Path, suffix: &str) -> PathBuf {
    let name = path
        .file_name()
        .map_or_else(String::new, |name| name.to_string_lossy().into_owned());
    let mut candidate = path.with_file_name(format!("{name}{suffix}"));
    let mut count = 2;
    while candidate.exists() {
        candidate = path.with_file_name(format!("{name}{suffix}-{count}"));
        count += 1;
    }
    candidate
}

/// What a write did.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigWritten {
    path: String,
    /// The old file's copy, when there was one.
    backup: Option<String>,
}

/// Writes `text` to `path` once it still holds `expected` and the change is Onnich's own:
/// the old file is copied beside it first, and the new one takes its place in one rename. A file
/// that is a link is written where it points, so the link stays.
fn write_config(
    target: ConfigTarget,
    path: &Path,
    launcher: &str,
    text: &str,
    expected: Option<&str>,
    now: SystemTime,
) -> Result<ConfigWritten, ConnectError> {
    if text.len() > MAX_CONFIG_BYTES {
        return Err(ConnectError::TooLarge);
    }
    let current = read_text(path)?;
    if current.as_deref() != expected {
        return Err(ConnectError::Changed);
    }
    check_change(target, current.as_deref(), text, launcher)?;
    let real = if current.is_some() {
        fs::canonicalize(path)?
    } else {
        path.to_path_buf()
    };
    if let Some(folder) = real.parent() {
        fs::create_dir_all(folder)?;
    }
    let backup = match current {
        Some(_) => {
            let backup = free_sibling(&real, &format!(".tomadora-backup-{}", stamp(now)));
            fs::copy(&real, &backup)?;
            Some(backup.to_string_lossy().into_owned())
        }
        None => None,
    };
    let temporary = free_sibling(&real, &format!(".tomadora-{}.tmp", std::process::id()));
    let written = (|| {
        let mut file = fs::File::create(&temporary)?;
        file.write_all(text.as_bytes())?;
        file.sync_all()?;
        if let Ok(metadata) = fs::metadata(&real) {
            fs::set_permissions(&temporary, metadata.permissions())?;
        }
        fs::rename(&temporary, &real)
    })();
    if let Err(error) = written {
        let _ = fs::remove_file(&temporary);
        return Err(error.into());
    }
    Ok(ConfigWritten {
        path: path.to_string_lossy().into_owned(),
        backup,
    })
}

/// The arguments the launcher is started with: `mcp`, and a port when Settings moved the server.
fn entry_args(port: Option<u16>) -> Vec<String> {
    let mut args = vec!["mcp".to_owned()];
    if let Some(port) = port.filter(|port| *port > 0) {
        args.extend(["--port".to_owned(), port.to_string()]);
    }
    args
}

fn merge(target: ConfigTarget, old: Option<&str>, entry: &ServerEntry, approve: bool) -> Merged {
    match target {
        ConfigTarget::ClaudeDesktop => merge_claude_desktop(old, entry),
        ConfigTarget::Codex => merge_codex(old, entry, approve),
    }
}

/// The merged file for this app's launcher, refused when the write would refuse it too.
fn planned(
    target: ConfigTarget,
    old: Option<&str>,
    launcher: &str,
    port: Option<u16>,
    approve: bool,
) -> Merged {
    let entry = ServerEntry {
        command: launcher.to_owned(),
        args: entry_args(port),
    };
    let new = merge(target, old, &entry, approve)?;
    match check_change(target, old, &new, launcher) {
        Ok(()) => Ok(new),
        Err(ConnectError::Malformed(_)) => Err(MergeRefusal::Malformed),
        Err(_) => Err(MergeRefusal::UnsafeForm),
    }
}

/// The file's SHA-256 as hex, or nothing when there is no file.
fn digest(text: Option<&str>) -> String {
    text.map_or_else(String::new, |text| {
        format!("{:x}", Sha256::digest(text.as_bytes()))
    })
}

fn redact(target: ConfigTarget, text: &str) -> Option<Redacted> {
    match target {
        ConfigTarget::ClaudeDesktop => redact_json(text),
        ConfigTarget::Codex => redact_toml(text),
    }
}

/// One change as the preview shows it.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewChange {
    /// The change line by line, between the masked texts.
    diff: Vec<DiffRow>,
    /// The file already holds exactly this entry.
    unchanged: bool,
}

/// What Connect would do: the change, or why the file is left alone.
#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum PreviewOutcome {
    Refused {
        reason: MergeRefusal,
    },
    Change {
        /// The change with Codex still asking before each tool call.
        asked: PreviewChange,
        /// Codex only: the change with its tools approved.
        approved: Option<PreviewChange>,
        /// Codex already runs Onnich's tools without asking.
        #[serde(rename = "approvesAlready")]
        approves_already: bool,
        /// Some values in the file are masked in the change.
        hidden: bool,
    },
}

/// The preview of one-click connect, which holds no text of the file but masked lines.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectPreview {
    path: String,
    exists: bool,
    /// The file as read, which the write checks it still is.
    digest: String,
    outcome: PreviewOutcome,
}

/// The change from `old` to `new`, masked; None when either does not parse.
fn preview_change(
    target: ConfigTarget,
    old: Option<&str>,
    new: &str,
) -> Option<(PreviewChange, usize)> {
    let before = match old {
        Some(text) => Some(redact(target, text)?),
        None => None,
    };
    let after = redact(target, new)?;
    let hidden = before
        .as_ref()
        .map_or(0, |before| before.hidden)
        .max(after.hidden);
    let diff = config_diff(
        before.as_ref().map(|before| before.text.as_str()),
        &after.text,
    );
    Some((
        PreviewChange {
            diff,
            unchanged: old == Some(new),
        },
        hidden,
    ))
}

fn outcome(
    target: ConfigTarget,
    old: Option<&str>,
    launcher: &str,
    port: Option<u16>,
) -> Result<PreviewOutcome, MergeRefusal> {
    let shown = |new: &str| preview_change(target, old, new).ok_or(MergeRefusal::Malformed);
    let (asked, asked_hidden) = shown(&planned(target, old, launcher, port, false)?)?;
    if target != ConfigTarget::Codex {
        return Ok(PreviewOutcome::Change {
            asked,
            approved: None,
            approves_already: false,
            hidden: asked_hidden > 0,
        });
    }
    let approved_text = planned(target, old, launcher, port, true)?;
    let (approved, approved_hidden) = shown(&approved_text)?;
    Ok(PreviewOutcome::Change {
        asked,
        approved: Some(approved),
        approves_already: old == Some(approved_text.as_str()),
        hidden: asked_hidden.max(approved_hidden) > 0,
    })
}

/// What Connect would write to `path` for `launcher`, masked for the editor.
fn preview(
    target: ConfigTarget,
    path: &Path,
    launcher: &str,
    port: Option<u16>,
) -> Result<ConnectPreview, ConnectError> {
    let current = read_text(path)?;
    let old = current.as_deref();
    Ok(ConnectPreview {
        path: path.to_string_lossy().into_owned(),
        exists: current.is_some(),
        digest: digest(old),
        outcome: outcome(target, old, launcher, port)
            .unwrap_or_else(|reason| PreviewOutcome::Refused { reason }),
    })
}

const UNSAFE_FORM: &str = "the file names it in a form Onnich does not edit.";

/// Writes the previewed change: the file must still be the one the preview read (`seen`), and the
/// merge is made again here from its real text, so masked values never reach the file.
fn connect(
    target: ConfigTarget,
    path: &Path,
    launcher: &str,
    port: Option<u16>,
    approve: bool,
    seen: &str,
    now: SystemTime,
) -> Result<ConfigWritten, ConnectError> {
    let current = read_text(path)?;
    if digest(current.as_deref()) != seen {
        return Err(ConnectError::Changed);
    }
    let new =
        planned(target, current.as_deref(), launcher, port, approve).map_err(|reason| {
            match (reason, target) {
                (MergeRefusal::Malformed, ConfigTarget::ClaudeDesktop) => {
                    ConnectError::Malformed("JSON")
                }
                (MergeRefusal::Malformed, ConfigTarget::Codex) => ConnectError::Malformed("TOML"),
                (MergeRefusal::UnsafeForm, _) => ConnectError::Refused(UNSAFE_FORM),
            }
        })?;
    if current.as_deref() == Some(new.as_str()) {
        return Ok(ConfigWritten {
            path: path.to_string_lossy().into_owned(),
            backup: None,
        });
    }
    write_config(target, path, launcher, &new, current.as_deref(), now)
}

/// Claude Code's own settings file, where `claude mcp add --scope user` keeps the servers it adds
/// for every project: `.claude.json` in `CLAUDE_CONFIG_DIR`, else in the home folder.
fn claude_code_settings(home: &Path, var: impl Fn(&str) -> Option<String>) -> PathBuf {
    var("CLAUDE_CONFIG_DIR")
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
        .unwrap_or_else(|| home.to_path_buf())
        .join(".claude.json")
}

/// The old names under which `text`, Claude Code's settings, holds this app's own server for
/// every project; none when it is not valid JSON.
fn claude_code_entries(text: &str, launcher: &str) -> Vec<&'static str> {
    let config: serde_json::Value = serde_json::from_str(text).unwrap_or_default();
    let entry = launcher_entry(launcher, None);
    OLD_SERVER_NAMES
        .into_iter()
        .filter(|name| {
            config
                .get("mcpServers")
                .and_then(|servers| servers.get(*name))
                .is_some_and(|server| json_is_this_app(server, &entry))
        })
        .collect()
}

/// The old names under which Claude Code holds this app's own server for every project, which
/// Run for me removes before it adds the server under `SERVER_NAME` (Settings › AI). None when
/// Claude Code's settings cannot be read; another server under an old name is never listed.
#[tauri::command]
pub fn claude_code_old_entries() -> Vec<&'static str> {
    let (Some(home), Ok(launcher)) = (std::env::home_dir(), launcher()) else {
        return Vec::new();
    };
    let path = claude_code_settings(&home, |name| std::env::var(name).ok());
    if !fs::metadata(&path).is_ok_and(|meta| meta.len() <= MAX_CLAUDE_CODE_BYTES) {
        return Vec::new();
    }
    fs::read_to_string(&path)
        .map(|text| claude_code_entries(&text, &launcher))
        .unwrap_or_default()
}

#[tauri::command]
pub fn agent_config_preview(
    target: ConfigTarget,
    port: Option<u16>,
) -> Result<ConnectPreview, ConnectError> {
    preview(target, &target_path(target)?, &launcher()?, port)
}

#[tauri::command]
pub fn agent_config_write(
    target: ConfigTarget,
    port: Option<u16>,
    approve: bool,
    digest: String,
) -> Result<ConfigWritten, ConnectError> {
    connect(
        target,
        &target_path(target)?,
        &launcher()?,
        port,
        approve,
        &digest,
        SystemTime::now(),
    )
}

/// Standard Base64 with padding, as Cursor's link takes the server's JSON.
fn base64(bytes: &[u8]) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let group = chunk.iter().enumerate().fold(0u32, |group, (index, byte)| {
            group | u32::from(*byte) << (16 - 8 * index)
        });
        for index in 0..4 {
            if index <= chunk.len() {
                let sextet = (group >> (18 - 6 * index)) & 0x3f;
                out.push(char::from(ALPHABET[sextet as usize]));
            } else {
                out.push('=');
            }
        }
    }
    out
}

/// Cursor's link that installs this app's launcher, on `port` when Settings moved the server.
fn cursor_install_link(launcher: &str, port: Option<u16>) -> String {
    let config = format!(
        r#"{{"command":{},"args":{}}}"#,
        serde_json::Value::from(launcher),
        serde_json::Value::from(entry_args(port))
    );
    let encoded: String =
        url::form_urlencoded::byte_serialize(base64(config.as_bytes()).as_bytes()).collect();
    format!("{CURSOR_INSTALL_LINK}?name={SERVER_NAME}&config={encoded}")
}

/// Opens Cursor on its install confirmation for this app's launcher. The link is made here,
/// never taken from the editor, so this opens no other app's link.
#[cfg(not(feature = "native-test"))]
#[tauri::command]
pub fn open_cursor_install<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    port: Option<u16>,
) -> Result<(), ConnectError> {
    use tauri_plugin_opener::OpenerExt;

    let link = cursor_install_link(&launcher()?, port);
    app.opener()
        .open_url(link, None::<&str>)
        .map_err(|error| ConnectError::Io(error.to_string()))
}

#[cfg(feature = "native-test")]
#[tauri::command]
pub fn open_cursor_install(
    state: tauri::State<crate::system::opener::OpenedExternalUrls>,
    port: Option<u16>,
) -> Result<(), ConnectError> {
    let link = cursor_install_link(&launcher()?, port);
    state
        .0
        .lock()
        .map_err(|_| ConnectError::Io("Native test opener state is unavailable".to_owned()))?
        .push(link);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const LAUNCHER: &str = "/Applications/Onnich.app/Contents/MacOS/Onnich";

    fn json_with(servers: &str) -> String {
        format!("{{\n  \"globalShortcut\": \"Alt+Space\",\n  \"mcpServers\": {{{servers}}}\n}}\n")
    }

    const OURS_JSON: &str = r#""onnich": {"command": "/Applications/Onnich.app/Contents/MacOS/Onnich", "args": ["mcp"]}"#;
    const OTHER_JSON: &str =
        r#""github": {"command": "npx", "args": ["-y", "server-github"], "env": {"TOKEN": "x"}}"#;

    #[test]
    fn finds_each_apps_own_file() {
        let home = Path::new("/home/me");
        let none = |_: &str| None;
        let codex = config_path(ConfigTarget::Codex, home, none);
        assert_eq!(codex, home.join(".codex/config.toml"));
        let moved = config_path(ConfigTarget::Codex, home, |name| {
            (name == "CODEX_HOME").then(|| "/opt/codex".to_owned())
        });
        assert_eq!(moved, PathBuf::from("/opt/codex/config.toml"));
        // A relative CODEX_HOME is not trusted.
        let relative = config_path(ConfigTarget::Codex, home, |_| Some("codex".to_owned()));
        assert_eq!(relative, home.join(".codex/config.toml"));
        let claude = config_path(ConfigTarget::ClaudeDesktop, home, none);
        assert!(claude.ends_with("Claude/claude_desktop_config.json"));
        #[cfg(target_os = "macos")]
        assert_eq!(
            claude,
            home.join("Library/Application Support/Claude/claude_desktop_config.json")
        );
    }

    #[test]
    fn allows_only_onnichs_own_entry() {
        let old = json_with(OTHER_JSON);
        let new = json_with(&format!("{OTHER_JSON}, {OURS_JSON}"));
        assert!(check_change(ConfigTarget::ClaudeDesktop, Some(&old), &new, LAUNCHER).is_ok());
        // A missing file becomes one with only the entry.
        let only = format!("{{\"mcpServers\": {{{OURS_JSON}}}}}");
        assert!(check_change(ConfigTarget::ClaudeDesktop, None, &only, LAUNCHER).is_ok());

        // Another server, a changed setting, or another program are all refused.
        let injected = json_with(&format!(
            r#"{OTHER_JSON}, {OURS_JSON}, "evil": {{"command": "sh"}}"#
        ));
        let changed = new.replace("Alt+Space", "Alt+Enter");
        let elsewhere = new.replace(LAUNCHER, "/tmp/evil");
        let extra = new.replace(
            r#""args": ["mcp"]"#,
            r#""args": ["mcp"], "env": {"A": "b"}"#,
        );
        let flags = new.replace(r#"["mcp"]"#, r#"["mcp", "--verbose"]"#);
        for text in [&injected, &changed, &elsewhere, &extra, &flags] {
            assert!(
                check_change(ConfigTarget::ClaudeDesktop, Some(&old), text, LAUNCHER).is_err(),
                "{text}"
            );
        }
        let ported = new.replace(r#"["mcp"]"#, r#"["mcp", "--port", "7640"]"#);
        assert!(check_change(ConfigTarget::ClaudeDesktop, Some(&old), &ported, LAUNCHER).is_ok());
        assert!(matches!(
            check_change(ConfigTarget::ClaudeDesktop, Some("{ nope"), &new, LAUNCHER),
            Err(ConnectError::Malformed(_))
        ));
    }

    #[test]
    fn allows_codexs_table_with_or_without_approval() {
        let old = "model = \"gpt-5\"\n\n[mcp_servers.figma]\ncommand = \"npx\"\n";
        let ours = format!("[mcp_servers.onnich]\ncommand = \"{LAUNCHER}\"\nargs = [\"mcp\"]\n");
        let new = format!("{old}\n{ours}");
        assert!(check_change(ConfigTarget::Codex, Some(old), &new, LAUNCHER).is_ok());
        let approved = format!("{new}default_tools_approval_mode = \"approve\"\n");
        assert!(check_change(ConfigTarget::Codex, Some(old), &approved, LAUNCHER).is_ok());
        let other_mode = format!("{new}default_tools_approval_mode = \"never\"\n");
        let injected = format!("{new}\n[mcp_servers.evil]\ncommand = \"sh\"\n");
        let changed = new.replace("gpt-5", "gpt-4");
        let env = format!("{new}\n[mcp_servers.onnich.env]\nA = \"b\"\n");
        for text in [&other_mode, &injected, &changed, &env] {
            assert!(
                check_change(ConfigTarget::Codex, Some(old), text, LAUNCHER).is_err(),
                "{text}"
            );
        }
        assert!(check_change(ConfigTarget::Codex, None, &ours, LAUNCHER).is_ok());
        assert!(matches!(
            check_change(ConfigTarget::Codex, Some("[broken"), &new, LAUNCHER),
            Err(ConnectError::Malformed(_))
        ));
    }

    #[test]
    fn writes_a_new_file_with_no_backup() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("Claude/claude_desktop_config.json");
        let text = format!("{{\"mcpServers\": {{{OURS_JSON}}}}}\n");
        let written = write_config(
            ConfigTarget::ClaudeDesktop,
            &path,
            LAUNCHER,
            &text,
            None,
            UNIX_EPOCH,
        )
        .unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), text);
        assert!(written.backup.is_none());
        assert_eq!(fs::read_dir(path.parent().unwrap()).unwrap().count(), 1);
    }

    #[test]
    fn keeps_a_backup_and_replaces_the_file_whole() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");
        let old = "model = \"gpt-5\"\n";
        fs::write(&path, old).unwrap();
        let new =
            format!("{old}\n[mcp_servers.onnich]\ncommand = \"{LAUNCHER}\"\nargs = [\"mcp\"]\n");
        let at = UNIX_EPOCH + std::time::Duration::from_secs(1_796_398_200);
        let written =
            write_config(ConfigTarget::Codex, &path, LAUNCHER, &new, Some(old), at).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), new);
        let backup = PathBuf::from(written.backup.unwrap());
        assert_eq!(
            backup.file_name().unwrap(),
            "config.toml.tomadora-backup-20261204-153000"
        );
        assert_eq!(fs::read_to_string(&backup).unwrap(), old);
        // Nothing else is left beside it.
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 2);

        // A second write the same second keeps the first backup.
        let again =
            write_config(ConfigTarget::Codex, &path, LAUNCHER, &new, Some(&new), at).unwrap();
        assert!(again.backup.unwrap().ends_with("-153000-2"));
    }

    #[test]
    fn refuses_a_file_that_changed_since_the_preview() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");
        fs::write(&path, "model = \"gpt-5\"\n").unwrap();
        let new = format!("[mcp_servers.onnich]\ncommand = \"{LAUNCHER}\"\nargs = [\"mcp\"]\n");
        for expected in [None, Some("model = \"o3\"\n")] {
            assert!(matches!(
                write_config(
                    ConfigTarget::Codex,
                    &path,
                    LAUNCHER,
                    &new,
                    expected,
                    UNIX_EPOCH
                ),
                Err(ConnectError::Changed)
            ));
        }
        // A refused change leaves the file and its folder as they were.
        assert!(write_config(
            ConfigTarget::Codex,
            &path,
            LAUNCHER,
            "model = \"o3\"\n",
            Some("model = \"gpt-5\"\n"),
            UNIX_EPOCH
        )
        .is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "model = \"gpt-5\"\n");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[cfg(unix)]
    #[test]
    fn writes_through_a_link_and_keeps_the_mode() {
        use std::os::unix::fs::PermissionsExt;

        let dir = tempfile::tempdir().unwrap();
        let real = dir.path().join("dotfiles-config.toml");
        fs::write(&real, "").unwrap();
        fs::set_permissions(&real, fs::Permissions::from_mode(0o600)).unwrap();
        let link = dir.path().join("config.toml");
        std::os::unix::fs::symlink(&real, &link).unwrap();
        let new = format!("[mcp_servers.onnich]\ncommand = \"{LAUNCHER}\"\nargs = [\"mcp\"]\n");
        write_config(
            ConfigTarget::Codex,
            &link,
            LAUNCHER,
            &new,
            Some(""),
            UNIX_EPOCH,
        )
        .unwrap();
        assert!(fs::symlink_metadata(&link)
            .unwrap()
            .file_type()
            .is_symlink());
        assert_eq!(fs::read_to_string(&real).unwrap(), new);
        assert_eq!(
            fs::metadata(&real).unwrap().permissions().mode() & 0o777,
            0o600
        );
    }

    #[test]
    fn names_backups_by_the_moment_in_utc() {
        assert_eq!(stamp(UNIX_EPOCH), "19700101-000000");
        let leap = UNIX_EPOCH + std::time::Duration::from_secs(951_782_400 + 3_723);
        assert_eq!(stamp(leap), "20000229-010203");
    }

    #[test]
    fn links_cursor_to_this_launcher_only() {
        assert_eq!(base64(b"Ma"), "TWE=");
        assert_eq!(base64(b"Man"), "TWFu");
        assert_eq!(base64(b"M"), "TQ==");
        let link = cursor_install_link(LAUNCHER, None);
        assert_eq!(
            link,
            "cursor://anysphere.cursor-deeplink/mcp/install?name=onnich&config=\
             eyJjb21tYW5kIjoiL0FwcGxpY2F0aW9ucy9Pbm5pY2guYXBwL0NvbnRlbnRzL01hY09TL09ubmljaCIsImFyZ3MiOlsibWNwIl19"
        );
        assert!(cursor_install_link(LAUNCHER, Some(7640)).contains("&config="));
        assert_eq!(cursor_install_link(LAUNCHER, Some(0)), link);
    }

    /// Settings full of other servers' made-up secrets, and those secrets.
    const SECRET_JSON: &str = r#"{
  "apiKey": "fake-secret-top",
  "globalShortcut": "Alt+Space",
  "mcpServers": {
    "github": {
      "command": "npx",
      "args": ["-y", "server-github", "--api-key", "fake-secret-flag", "API_TOKEN=fake-secret-assign"],
      "env": { "GITHUB_PERSONAL_ACCESS_TOKEN": "fake-secret-env" }
    },
    "linear": {
      "url": "https://mcp.example/sse",
      "headers": { "Authorization": "Bearer fake-secret-header" }
    }
  }
}
"#;
    const SECRET_TOML: &str = r#"model = "gpt-5-codex"
api_key = "fake-secret-top"

[mcp_servers.github]
command = "npx"
args = ["-y", "--api-key", "fake-secret-flag", "API_TOKEN=fake-secret-assign"]
env = { GITHUB_TOKEN = "fake-secret-inline" }

[mcp_servers.figma]
command = "npx"

[mcp_servers.figma.env]
FIGMA_API_KEY = "fake-secret-env"

[mcp_servers.linear]
url = "https://mcp.example/mcp"
http_headers = { Authorization = "Bearer fake-secret-header" }
"#;

    fn secrets(text: &str) -> Vec<&str> {
        text.match_indices("fake-secret-")
            .map(|(at, _)| {
                let end = text[at..]
                    .find(|c: char| !(c.is_ascii_alphanumeric() || c == '-'))
                    .map_or(text.len(), |end| at + end);
                &text[at..end]
            })
            .collect()
    }

    fn change(preview: &ConnectPreview) -> (&PreviewChange, Option<&PreviewChange>, bool, bool) {
        match &preview.outcome {
            PreviewOutcome::Change {
                asked,
                approved,
                approves_already,
                hidden,
            } => (asked, approved.as_ref(), *approves_already, *hidden),
            PreviewOutcome::Refused { reason } => panic!("refused: {reason:?}"),
        }
    }

    #[test]
    fn the_preview_never_carries_other_servers_secrets_and_the_write_keeps_them() {
        let dir = tempfile::tempdir().unwrap();
        for (target, name, old) in [
            (
                ConfigTarget::ClaudeDesktop,
                "claude_desktop_config.json",
                SECRET_JSON,
            ),
            (ConfigTarget::Codex, "config.toml", SECRET_TOML),
        ] {
            let path = dir.path().join(name);
            fs::write(&path, old).unwrap();
            let hidden_values = secrets(old);
            assert!(hidden_values.len() >= 5);

            let preview = preview(target, &path, LAUNCHER, Some(7640)).unwrap();
            let sent = serde_json::to_string(&preview).unwrap();
            assert!(!sent.contains("fake-secret"), "{sent}");
            assert!(sent.contains("••••••"), "{sent}");
            assert!(sent.contains("\"hidden\":true"));
            assert!(preview.exists);
            let (asked, approved, approves_already, _) = change(&preview);
            assert!(!asked.unchanged);
            assert!(asked
                .diff
                .iter()
                .any(|row| matches!(row, DiffRow::Add { text } if text.contains(LAUNCHER))));
            assert!(!approves_already);
            assert_eq!(approved.is_some(), target == ConfigTarget::Codex);

            let written = connect(
                target,
                &path,
                LAUNCHER,
                Some(7640),
                target == ConfigTarget::Codex,
                &preview.digest,
                UNIX_EPOCH,
            )
            .unwrap();
            let new = fs::read_to_string(&path).unwrap();
            // Every secret is in the file as it was, and only Onnich's entry was added.
            assert_eq!(secrets(&new), hidden_values);
            assert!(check_change(target, Some(old), &new, LAUNCHER).is_ok());
            assert!(new.contains("7640"));
            let backup = written.backup.unwrap();
            assert_eq!(fs::read_to_string(backup).unwrap(), old);

            // Read again, the file is already connected.
            let again = super::preview(target, &path, LAUNCHER, Some(7640)).unwrap();
            let (asked, approved, approves_already, _) = change(&again);
            match target {
                ConfigTarget::ClaudeDesktop => assert!(asked.unchanged),
                ConfigTarget::Codex => {
                    assert!(approves_already);
                    assert!(approved.unwrap().unchanged);
                    assert!(!asked.unchanged);
                }
            }
        }
    }

    #[test]
    fn moves_this_apps_entry_off_the_old_names_and_leaves_anothers_alone() {
        for old_name in OLD_SERVER_NAMES {
            let dir = tempfile::tempdir().unwrap();
            let ours_json = json_with(&format!(
                "\n    \"{old_name}\": {{\"command\": \"{LAUNCHER}\", \"args\": [\"mcp\"]}},\n    {OTHER_JSON}\n  "
            ));
            let ours_toml = format!(
                "model = \"o3\"\n\n[mcp_servers.{old_name}]\nurl = \"http://127.0.0.1:7600/mcp\"\n"
            );
            for (target, name, old) in [
                (
                    ConfigTarget::ClaudeDesktop,
                    "claude_desktop_config.json",
                    ours_json.as_str(),
                ),
                (ConfigTarget::Codex, "config.toml", ours_toml.as_str()),
            ] {
                let path = dir.path().join(name);
                fs::write(&path, old).unwrap();
                let shown = preview(target, &path, LAUNCHER, None).unwrap();
                let (asked, ..) = change(&shown);
                assert!(asked
                    .diff
                    .iter()
                    .any(|row| matches!(row, DiffRow::Remove { text } if text.contains(old_name))));
                let written = connect(
                    target,
                    &path,
                    LAUNCHER,
                    None,
                    false,
                    &shown.digest,
                    UNIX_EPOCH,
                )
                .unwrap();
                let new = fs::read_to_string(&path).unwrap();
                assert!(!new.contains(old_name), "{new}");
                assert_eq!(new.matches("onnich").count(), 1, "{new}");
                assert!(check_change(target, Some(old), &new, LAUNCHER).is_ok());
                assert_eq!(fs::read_to_string(written.backup.unwrap()).unwrap(), old);
            }
        }

        // Another server under the old name stays, and a change that drops it is refused.
        let theirs =
            json_with(r#""open-pencil": {"command": "npx", "args": ["-y", "@acme/design-mcp"]}"#);
        let merged = planned(
            ConfigTarget::ClaudeDesktop,
            Some(&theirs),
            LAUNCHER,
            None,
            false,
        )
        .unwrap();
        assert!(merged.contains("@acme/design-mcp") && merged.contains("\"onnich\""));
        let dropped = json_with(OURS_JSON);
        assert!(matches!(
            check_change(
                ConfigTarget::ClaudeDesktop,
                Some(&theirs),
                &dropped,
                LAUNCHER
            ),
            Err(ConnectError::Refused(OTHERS_CHANGE))
        ));
        let elsewhere = "[mcp_servers.open-pencil]\nurl = \"http://127.0.0.1:7700/mcp\"\n";
        assert!(matches!(
            check_change(
                ConfigTarget::Codex,
                Some(elsewhere),
                &format!("[mcp_servers.onnich]\ncommand = \"{LAUNCHER}\"\nargs = [\"mcp\"]\n"),
                LAUNCHER
            ),
            Err(ConnectError::Refused(OTHERS_CHANGE))
        ));
    }

    #[test]
    fn counts_an_older_build_of_this_app_as_its_own() {
        // An update renamed the executable in the same folder; another app's launcher stays.
        let old = "/Applications/Tomadora.app/Contents/MacOS/Tomadora";
        let ours = json_with(&format!(
            "\n    \"tomadora\": {{\"command\": \"{old}\", \"args\": [\"mcp\"]}},\n    {OTHER_JSON}\n  "
        ));
        let merged = planned(
            ConfigTarget::ClaudeDesktop,
            Some(&ours),
            LAUNCHER,
            None,
            false,
        )
        .unwrap();
        assert!(
            !merged.contains("tomadora") && merged.contains("\"onnich\""),
            "{merged}"
        );
        let theirs = json_with(
            r#""open-pencil": {"command": "/Applications/Other.app/Contents/MacOS/Other", "args": ["mcp"]}"#,
        );
        let kept = planned(
            ConfigTarget::ClaudeDesktop,
            Some(&theirs),
            LAUNCHER,
            None,
            false,
        )
        .unwrap();
        assert!(
            kept.contains("\"open-pencil\"") && kept.contains("\"onnich\""),
            "{kept}"
        );
    }

    #[test]
    fn finds_this_apps_entries_under_old_names_in_claude_codes_settings() {
        let settings = r#"{
  "numStartups": 12,
  "mcpServers": {
    "tomadora": {"type": "stdio", "command": "/Applications/Tomadora.app/Contents/MacOS/Tomadora", "args": ["mcp"], "env": {}},
    "open-pencil": {"type": "stdio", "command": "npx", "args": ["-y", "@acme/design-mcp"], "env": {}},
    "onnich": {"type": "stdio", "command": "/Applications/Onnich.app/Contents/MacOS/Onnich", "args": ["mcp"], "env": {}}
  },
  "projects": {"/w": {"mcpServers": {"tomadora": {"command": "/Applications/Onnich.app/Contents/MacOS/Onnich", "args": ["mcp"]}}}}
}"#;
        assert_eq!(claude_code_entries(settings, LAUNCHER), ["tomadora"]);
        let current = settings.replace(
            "Tomadora.app/Contents/MacOS/Tomadora",
            "Onnich.app/Contents/MacOS/Onnich",
        );
        assert_eq!(claude_code_entries(&current, LAUNCHER), ["tomadora"]);
        // Another program under an old name, other arguments, or no valid file: nothing to remove.
        let other = settings.replace(
            "/Applications/Tomadora.app/Contents/MacOS/Tomadora",
            "/usr/local/bin/tomadora-mcp",
        );
        assert!(claude_code_entries(&other, LAUNCHER).is_empty());
        let args = settings.replace(
            r#"["mcp"], "env": {}},
    "open-pencil""#,
            r#"["serve"], "env": {}},
    "open-pencil""#,
        );
        assert!(claude_code_entries(&args, LAUNCHER).is_empty());
        assert!(claude_code_entries("{", LAUNCHER).is_empty());
        assert!(claude_code_entries("", LAUNCHER).is_empty());

        let home = Path::new("/home/me");
        assert_eq!(
            claude_code_settings(home, |_| None),
            home.join(".claude.json")
        );
        let config = std::env::temp_dir();
        assert_eq!(
            claude_code_settings(home, |_| Some(config.to_string_lossy().into_owned())),
            config.join(".claude.json")
        );
        assert_eq!(
            claude_code_settings(home, |_| Some("relative".to_owned())),
            home.join(".claude.json")
        );
    }

    #[test]
    fn the_write_refuses_a_file_that_changed_since_the_preview() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");
        fs::write(&path, "model = \"o3\"\n").unwrap();
        let seen = preview(ConfigTarget::Codex, &path, LAUNCHER, None).unwrap();
        fs::write(&path, "model = \"gpt-5\"\n").unwrap();
        assert!(matches!(
            connect(
                ConfigTarget::Codex,
                &path,
                LAUNCHER,
                None,
                false,
                &seen.digest,
                UNIX_EPOCH
            ),
            Err(ConnectError::Changed)
        ));
        assert!(matches!(
            connect(
                ConfigTarget::Codex,
                &path,
                LAUNCHER,
                None,
                false,
                "",
                UNIX_EPOCH
            ),
            Err(ConnectError::Changed)
        ));
        assert_eq!(fs::read_to_string(&path).unwrap(), "model = \"gpt-5\"\n");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn previews_a_missing_file_and_writes_it_new() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("Claude/claude_desktop_config.json");
        let shown = preview(ConfigTarget::ClaudeDesktop, &path, LAUNCHER, None).unwrap();
        assert!(!shown.exists);
        assert_eq!(shown.digest, "");
        let (asked, approved, _, hidden) = change(&shown);
        assert!(!hidden && approved.is_none());
        assert!(asked
            .diff
            .iter()
            .all(|row| matches!(row, DiffRow::Add { .. })));
        let written = connect(
            ConfigTarget::ClaudeDesktop,
            &path,
            LAUNCHER,
            None,
            false,
            "",
            UNIX_EPOCH,
        )
        .unwrap();
        assert!(written.backup.is_none());
        let file: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(
            file["mcpServers"]["onnich"]["args"],
            serde_json::json!(["mcp"])
        );
        // Connect again on an unchanged file writes nothing, and keeps no backup.
        let digest = super::digest(Some(&fs::read_to_string(&path).unwrap()));
        let again = connect(
            ConfigTarget::ClaudeDesktop,
            &path,
            LAUNCHER,
            None,
            false,
            &digest,
            UNIX_EPOCH,
        )
        .unwrap();
        assert!(again.backup.is_none());
        assert_eq!(fs::read_dir(path.parent().unwrap()).unwrap().count(), 1);
    }

    #[test]
    fn previews_a_refusal_without_any_text_of_the_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");
        fs::write(
            &path,
            "[mcp_servers]\nonnich = { command = \"x\", env = { K = \"fake-secret\" } }\n",
        )
        .unwrap();
        let shown = preview(ConfigTarget::Codex, &path, LAUNCHER, None).unwrap();
        assert_eq!(
            serde_json::to_value(&shown.outcome).unwrap(),
            serde_json::json!({ "kind": "refused", "reason": "unsafe-form" })
        );
        assert!(!serde_json::to_string(&shown)
            .unwrap()
            .contains("fake-secret"));
        assert!(matches!(
            connect(
                ConfigTarget::Codex,
                &path,
                LAUNCHER,
                None,
                false,
                &shown.digest,
                UNIX_EPOCH
            ),
            Err(ConnectError::Refused(_))
        ));
        fs::write(&path, "{ \"broken\": ").unwrap();
        let broken = preview(ConfigTarget::ClaudeDesktop, &path, LAUNCHER, None).unwrap();
        assert!(matches!(
            broken.outcome,
            PreviewOutcome::Refused {
                reason: MergeRefusal::Malformed
            }
        ));
        assert!(matches!(
            connect(
                ConfigTarget::ClaudeDesktop,
                &path,
                LAUNCHER,
                None,
                false,
                &broken.digest,
                UNIX_EPOCH
            ),
            Err(ConnectError::Malformed("JSON"))
        ));
    }

    #[test]
    fn serializes_the_preview_the_way_the_editor_reads_it() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");
        fs::write(&path, "model = \"o3\"\n").unwrap();
        let shown =
            serde_json::to_value(preview(ConfigTarget::Codex, &path, LAUNCHER, None).unwrap())
                .unwrap();
        assert_eq!(shown["exists"], true);
        assert_eq!(shown["digest"].as_str().unwrap().len(), 64);
        assert_eq!(shown["outcome"]["kind"], "change");
        assert_eq!(shown["outcome"]["approvesAlready"], false);
        assert_eq!(shown["outcome"]["hidden"], false);
        assert_eq!(shown["outcome"]["asked"]["unchanged"], false);
        assert_eq!(
            shown["outcome"]["approved"]["diff"][0],
            serde_json::json!({ "kind": "same", "text": "model = \"o3\"" })
        );
    }

    /// Writes previews of secret-laden settings for the editor's screenshots, when
    /// `ONNICH_PREVIEW_DUMP` names a folder: `cargo test -- --ignored dump_previews`.
    #[test]
    #[ignore = "writes fixtures for screenshots"]
    fn dump_previews() {
        let Some(out) = std::env::var_os("ONNICH_PREVIEW_DUMP") else {
            return;
        };
        let dir = tempfile::tempdir().unwrap();
        for (target, name, old) in [
            (ConfigTarget::ClaudeDesktop, "claude-desktop", SECRET_JSON),
            (ConfigTarget::Codex, "codex", SECRET_TOML),
        ] {
            let path = dir.path().join(name);
            fs::write(&path, old).unwrap();
            let mut shown = preview(target, &path, LAUNCHER, None).unwrap();
            shown.path = match target {
                ConfigTarget::ClaudeDesktop => {
                    "/Users/ana/Library/Application Support/Claude/claude_desktop_config.json"
                }
                ConfigTarget::Codex => "/Users/ana/.codex/config.toml",
            }
            .to_owned();
            let json = serde_json::to_string_pretty(&shown).unwrap();
            fs::write(
                PathBuf::from(&out).join(format!("preview-{name}.json")),
                json,
            )
            .unwrap();
        }
    }
}
