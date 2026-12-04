//! Finding the running app's MCP server: the discovery file the server writes beside its socket,
//! readable by this user alone (`writeDiscoveryFile` in `packages/mcp/src/transport/discovery.ts`).
//! It names the server's port and token; the launcher connects with the client token derived from
//! it, which opens the MCP tools and nothing else, so no MCP client's settings hold a token.

use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use serde::Deserialize;
use sha2::{Digest, Sha256};

/// The port the app's server takes unless Settings names another: `AUTOMATION_HTTP_PORT`.
pub const DEFAULT_PORT: u16 = 7600;
/// How long a server gets to accept a connection before it counts as gone.
const PROBE_TIMEOUT: Duration = Duration::from_millis(400);

/// A server the launcher can reach: where it listens, and the token it takes, if any.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Server {
    pub port: u16,
    pub token: Option<String>,
}

/// The fields of a discovery file the launcher reads (`DiscoveryInfo`).
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DiscoveryFile {
    http_port: u16,
    auth_required: bool,
    #[serde(default)]
    auth_token: Option<String>,
    #[serde(default)]
    client_token: Option<String>,
}

/// The server a discovery file describes, when it listens on TCP. A file from a server that
/// predates client tokens names only the server's own, from which the client token follows.
fn server_from(text: &str) -> Option<Server> {
    let file: DiscoveryFile = serde_json::from_str(text).ok()?;
    if file.http_port == 0 {
        return None;
    }
    let token = if file.auth_required {
        Some(match (file.client_token, file.auth_token) {
            (Some(client), _) => client,
            (None, Some(server)) => crate::host::mcp::client_token(&server),
            (None, None) => return None,
        })
    } else {
        None
    };
    Some(Server {
        port: file.http_port,
        token,
    })
}

/// The names of the folder the app's server keeps its files in, on macOS and Windows and on other
/// systems: `DIR_NAMES` in `packages/mcp/src/transport/paths.ts`. On macOS and Windows it is the
/// app's own data folder, named for its bundle identifier (`identifier` in `tauri.conf.json`), as
/// another app may own a folder named `Tomadora`.
const DIR_NAMES: (&str, &str) = ("com.touchstage.forevector", "tomadora");
/// The names servers from before used (`LEGACY_DIR_NAMES` there), newest first, still read so a
/// server an older build started is found.
const LEGACY_DIR_NAMES: [(&str, &str); 2] =
    [("Tomadora", "tomadora"), ("OpenPencil", "openpencil")];

/// The folder the desktop app's server keeps its files in under `names`: `getPlatformDir` in
/// `packages/mcp/src/transport/paths.ts`.
fn platform_dir((name, unix_name): (&str, &str)) -> Option<PathBuf> {
    let home = std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from);
    if cfg!(target_os = "macos") {
        return home.map(|home| home.join("Library/Application Support").join(name));
    }
    if cfg!(windows) {
        let local = std::env::var_os("LOCALAPPDATA")
            .filter(|dir| !dir.is_empty())
            .map(PathBuf::from)
            .or_else(|| home.map(|home| home.join("AppData").join("Local")));
        return local.map(|dir| dir.join(name));
    }
    std::env::var_os("XDG_RUNTIME_DIR")
        .filter(|dir| !dir.is_empty())
        .map(|dir| PathBuf::from(dir).join(unix_name))
        .or_else(|| home.map(|home| home.join(format!(".{unix_name}"))))
}

/// The folder development servers keep their files in, one folder per port: the Vite plugin's
/// `runtimeDir` in `src/app/automation/bridge/vite-plugin.ts`. Only a development build of the
/// app looks there, since only one runs beside such a server.
fn dev_runtime_dir() -> Option<PathBuf> {
    cfg!(debug_assertions).then(|| std::env::temp_dir().join("open-pencil-mcp"))
}

/// The name of a development server's folder for `port`: the first 16 hex digits of the SHA-256
/// of its runtime id, `localhost-<port>`.
fn dev_runtime_name(port: u16) -> String {
    let digest = Sha256::digest(format!("localhost-{port}").as_bytes());
    hex::encode(digest)[..16].to_owned()
}

/// Whether `name` is a server's discovery file: `mcp.json`, or `mcp-<port>.json` off the default
/// port.
fn is_discovery_name(name: &str) -> bool {
    name == "mcp.json"
        || name
            .strip_prefix("mcp-")
            .and_then(|rest| rest.strip_suffix(".json"))
            .is_some_and(|port| !port.is_empty() && port.bytes().all(|b| b.is_ascii_digit()))
}

/// The discovery files that may describe a server on `port`, or on any port without one.
fn candidates_in(platform: Option<&Path>, dev: Option<&Path>, port: Option<u16>) -> Vec<PathBuf> {
    let mut found = Vec::new();
    if let Some(dir) = platform {
        match port {
            Some(DEFAULT_PORT) => found.push(dir.join("mcp.json")),
            Some(port) => found.push(dir.join(format!("mcp-{port}.json"))),
            None => found.extend(
                read_dir_names(dir)
                    .into_iter()
                    .filter(|name| is_discovery_name(name))
                    .map(|name| dir.join(name)),
            ),
        }
    }
    if let Some(dir) = dev {
        match port {
            Some(port) => found.push(dir.join(dev_runtime_name(port)).join("mcp.json")),
            None => found.extend(
                read_dir_names(dir)
                    .into_iter()
                    .map(|name| dir.join(name).join("mcp.json")),
            ),
        }
    }
    found
}

fn read_dir_names(dir: &Path) -> Vec<String> {
    std::fs::read_dir(dir)
        .map(|entries| {
            entries
                .flatten()
                .filter_map(|entry| entry.file_name().into_string().ok())
                .collect()
        })
        .unwrap_or_default()
}

/// The servers the files describe, newest file first, on `port` when one is given.
fn servers_in(paths: &[PathBuf], port: Option<u16>) -> Vec<Server> {
    let mut read: Vec<(SystemTime, Server)> = paths
        .iter()
        .filter_map(|path| {
            let text = std::fs::read_to_string(path).ok()?;
            let server = server_from(&text)?;
            let modified = std::fs::metadata(path)
                .and_then(|meta| meta.modified())
                .unwrap_or(SystemTime::UNIX_EPOCH);
            Some((modified, server))
        })
        .filter(|(_, server)| port.is_none_or(|port| server.port == port))
        .collect();
    read.sort_by_key(|entry| std::cmp::Reverse(entry.0));
    read.into_iter().map(|(_, server)| server).collect()
}

/// Whether something accepts connections on the server's port.
fn listening(server: &Server) -> bool {
    let address = SocketAddr::from((Ipv4Addr::LOCALHOST, server.port));
    TcpStream::connect_timeout(&address, PROBE_TIMEOUT).is_ok()
}

/// The running server to connect to: the one on `port`, or else the most recently started one,
/// skipping files a server that ended left behind. A server under one of the folder's old names,
/// which an older build started, is taken only when none under the current one answers.
pub fn find(port: Option<u16>) -> Option<Server> {
    let current = candidates_in(
        platform_dir(DIR_NAMES).as_deref(),
        dev_runtime_dir().as_deref(),
        port,
    );
    let current_dir = platform_dir(DIR_NAMES);
    let legacy = LEGACY_DIR_NAMES
        .into_iter()
        .map(platform_dir)
        // On Linux the folder kept its name.
        .filter(|dir| dir.is_some() && *dir != current_dir)
        .map(|dir| candidates_in(dir.as_deref(), None, port));
    std::iter::once(current)
        .chain(legacy)
        .find_map(|paths| servers_in(&paths, port).into_iter().find(listening))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_files_in_the_apps_own_folder_beside_the_old_ones() {
        let config: serde_json::Value =
            serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap();
        assert_eq!(config["identifier"], DIR_NAMES.0);
        let current = platform_dir(DIR_NAMES).unwrap();
        let [renamed, legacy] = LEGACY_DIR_NAMES.map(|names| platform_dir(names).unwrap());
        if cfg!(target_os = "macos") {
            assert!(current.ends_with("Library/Application Support/com.touchstage.forevector"));
            assert!(renamed.ends_with("Library/Application Support/Tomadora"));
            assert!(legacy.ends_with("Library/Application Support/OpenPencil"));
        }
        assert_eq!(current.parent(), renamed.parent());
        assert_eq!(current.parent(), legacy.parent());
    }

    #[test]
    fn names_a_development_servers_folder_as_the_vite_plugin_does() {
        // `safeRuntimeId('localhost-7640')` in src/app/automation/bridge/vite-plugin.ts.
        assert_eq!(dev_runtime_name(7640), "5c3f195380d5eaac");
    }

    #[test]
    fn reads_the_client_token_and_derives_it_from_an_older_file() {
        let file = r#"{"pid":1,"socketPath":null,"httpPort":7600,"authRequired":true,
            "authToken":"server-token","clientToken":"client","version":"0.18.0","startedAt":""}"#;
        assert_eq!(
            server_from(file),
            Some(Server {
                port: 7600,
                token: Some("client".to_owned())
            })
        );
        let older = r#"{"httpPort":7610,"authRequired":true,"authToken":"server-token"}"#;
        assert_eq!(
            server_from(older).and_then(|server| server.token),
            Some(crate::host::mcp::client_token("server-token"))
        );
        let open = r#"{"httpPort":7600,"authRequired":false,"authToken":null}"#;
        assert_eq!(server_from(open).and_then(|server| server.token), None);
        assert_eq!(server_from(r#"{"httpPort":0,"authRequired":false}"#), None);
        assert_eq!(
            server_from(r#"{"httpPort":7600,"authRequired":true}"#),
            None
        );
        assert_eq!(server_from("not json"), None);
    }

    #[test]
    fn looks_for_a_port_where_its_server_keeps_its_file() {
        let platform = Path::new("/p");
        let dev = Path::new("/d");
        assert_eq!(
            candidates_in(Some(platform), None, Some(DEFAULT_PORT)),
            vec![PathBuf::from("/p/mcp.json")]
        );
        assert_eq!(
            candidates_in(Some(platform), Some(dev), Some(7640)),
            vec![
                PathBuf::from("/p/mcp-7640.json"),
                PathBuf::from("/d/5c3f195380d5eaac/mcp.json")
            ]
        );
        assert!(is_discovery_name("mcp.json") && is_discovery_name("mcp-7610.json"));
        assert!(!is_discovery_name("mcp-.json") && !is_discovery_name("mcp-x.json"));
        assert!(!is_discovery_name("mcp.json.tmp"));
    }

    #[test]
    fn prefers_the_newest_file_on_the_port_asked_for() {
        let dir = tempfile::tempdir().unwrap();
        let write = |name: &str, port: u16, token: &str| {
            let path = dir.path().join(name);
            std::fs::write(
                &path,
                format!(r#"{{"httpPort":{port},"authRequired":true,"clientToken":"{token}"}}"#),
            )
            .unwrap();
            path
        };
        let old = write("mcp.json", 7600, "old");
        std::thread::sleep(Duration::from_millis(20));
        let new = write("mcp-7610.json", 7610, "new");
        let paths = candidates_in(Some(dir.path()), None, None);
        assert_eq!(paths.len(), 2);
        let all = servers_in(&paths, None);
        assert_eq!(all[0].token.as_deref(), Some("new"));
        assert_eq!(all[1].token.as_deref(), Some("old"));
        let on_port = servers_in(&[old, new], Some(7600));
        assert_eq!(on_port.len(), 1);
        assert_eq!(on_port[0].token.as_deref(), Some("old"));
    }

    #[test]
    fn skips_a_server_nothing_listens_for() {
        let listener = std::net::TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        assert!(listening(&Server { port, token: None }));
        drop(listener);
        assert!(!listening(&Server { port, token: None }));
    }
}
