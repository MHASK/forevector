//! The programs the editor may ask the app to start, and how each one starts. The editor names a
//! program and a few typed values; the executable, its arguments, its folder, and its environment
//! come from here, so a page in the editor cannot start anything else or change how these start.

use std::borrow::Cow;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::Deserialize;

/// The ACP agents Onnich starts, as `ACP_AGENTS` in `packages/core/src/ai/providers.ts` names
/// them.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Agent {
    ClaudeCode,
    Codex,
    GeminiCli,
    Antigravity,
    Cursor,
    GrokBuild,
}

impl Agent {
    pub fn name(self) -> &'static str {
        match self {
            Self::ClaudeCode => "Claude Code",
            Self::Codex => "Codex",
            Self::GeminiCli => "Gemini CLI",
            Self::Antigravity => "Antigravity",
            Self::Cursor => "Cursor",
            Self::GrokBuild => "Grok Build",
        }
    }

    fn command(self) -> (&'static str, &'static [&'static str]) {
        match self {
            Self::ClaudeCode => ("claude-agent-acp", &[]),
            Self::Codex => ("codex-acp", &[]),
            Self::GeminiCli => ("gemini", &["--acp"]),
            Self::Antigravity => ("agy", &["acp", "--process-per-session"]),
            Self::Cursor => ("cursor-agent", &["acp"]),
            Self::GrokBuild => ("grok", &["agent", "stdio"]),
        }
    }

    /// The login an agent signs in with outside ACP, for the agents that have one.
    fn sign_in(self) -> Option<(&'static str, &'static [&'static str])> {
        match self {
            Self::ClaudeCode => Some((
                "claude-agent-acp",
                &["--cli", "auth", "login", "--claudeai"],
            )),
            _ => None,
        }
    }

    /// The npm package that adds ACP to an agent that lacks it.
    fn adapter_package(self) -> Option<&'static str> {
        match self {
            Self::ClaudeCode => Some("@agentclientprotocol/claude-agent-acp"),
            Self::Codex => Some("@agentclientprotocol/codex-acp"),
            _ => None,
        }
    }
}

/// What an install puts in place: an agent's ACP adapter. Onnich's own companions are never
/// installed; they start only from beside the app (`super::bundled`).
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Package {
    Adapter { agent: Agent },
}

/// The MCP server's tool scope, as `ONNICH_MCP_SCOPE` reads it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum McpScope {
    Document,
    Selection,
}

/// A program the editor asks for, with the values it may choose.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum ProgramRequest {
    /// An ACP agent, talking ACP over its standard streams. One that `refuses_tools` has every
    /// permission request refused without asking, for a connection in which nothing may run;
    /// the editor can ask for less this way, never more.
    Agent {
        agent: Agent,
        #[serde(default)]
        refuses_tools: bool,
    },
    /// An agent's own login, which prints a page to open and reads a pasted code.
    SignIn { agent: Agent },
    /// A global npm install, from the public registry.
    Install { package: Package },
    /// Onnich's MCP server, with tokens the app makes (`super::mcp`).
    McpServer {
        /// Where it listens, from Settings › MCP; `ONNICH_MCP_PORT` overrides it.
        port: u16,
        /// MCP clients may connect without a token, with the client token's reach.
        tokenless_clients: bool,
        /// The folder its file tools work in.
        root: PathBuf,
        disabled_tools: Vec<String>,
        scope: McpScope,
    },
    /// The Pi harness companion, signed in with an API key or Pi's own folder; only as this build
    /// bundles it (`super::bundled::HARNESS`).
    Harness {
        api_key: Option<String>,
        agent_dir: Option<PathBuf>,
    },
    /// Claude Code's own `claude mcp add`, which adds this app's launcher for every
    /// project, on the port Settings moved the server to. The launcher is this executable, so the
    /// editor names no program or path (Settings › AI, "Run for me").
    AddToClaudeCode { port: Option<u16> },
    /// Claude Code's own `claude mcp remove`, for an older name of this app's server, which Run
    /// for me runs before the add; only while Claude Code holds this app's own entry under that
    /// name (`crate::agents::connect::claude_code_old_entries`).
    RemoveFromClaudeCode { name: String },
    /// An MCP server the person added and approved, by its id; it starts only as
    /// approved, from the app's own record (`super::user_mcp`), so the editor names no program.
    McpStdio { server: String },
}

/// How a program's streams are read: whether the app checks what passes between it and the
/// editor.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Protocol {
    /// ACP, whose permission requests and session settings the app handles; the flag refuses
    /// every request the person would be asked.
    Acp(Agent, bool),
    /// The harness's JSON lines, whose session settings the app checks.
    Harness,
    /// The MCP server, which asks the app before a tool reads or writes a file it was given, on
    /// the port it listens on.
    Mcp(u16),
    /// Output passed to the editor as it is.
    Plain,
}

/// A program resolved to what starts it.
#[derive(Debug, PartialEq, Eq)]
pub struct Launch {
    /// Owned for a person's approved MCP server (`super::user_mcp`).
    pub program: Cow<'static, str>,
    pub args: Vec<String>,
    pub env: BTreeMap<&'static str, String>,
    /// The variables a person's approved MCP server was given.
    pub user_env: BTreeMap<String, String>,
    /// Where it runs; `None` keeps the app's own folder.
    pub cwd: Option<PathBuf>,
    pub protocol: Protocol,
    /// A program the app ships that starts in place of `program` when this build has
    /// it (`super::bundled`).
    pub bundled: Option<&'static str>,
}

/// What a launch needs from the app that started it.
pub struct LaunchContext<'a> {
    /// The folder agents run in (`agent_workspace`).
    pub workspace: &'a Path,
    /// The editor's origin, which the MCP server lets call it.
    pub origin: &'a str,
    /// The MCP port the app was started with, `ONNICH_MCP_PORT`, over the editor's.
    pub mcp_port: Option<u16>,
}

/// A port the MCP server may listen on: unprivileged, so any user can open it.
pub fn mcp_port(text: &str) -> Result<u16, String> {
    text.trim()
        .parse::<u16>()
        .ok()
        .filter(|port| *port >= 1024)
        .ok_or_else(|| format!("{text:?} is not a port between 1024 and 65535."))
}

/// How long a started MCP server waits for the app before it exits; see `spawn.ts`.
const MCP_APP_TIMEOUT_MS: u32 = 30_000;

const PUBLIC_REGISTRY: &str = "--registry=https://registry.npmjs.org";

impl ProgramRequest {
    pub fn launch(&self, context: &LaunchContext) -> Result<Launch, String> {
        match self {
            Self::Agent {
                agent,
                refuses_tools,
            } => {
                let (program, args) = agent.command();
                Ok(Launch {
                    program: program.into(),
                    args: strings(args),
                    env: BTreeMap::new(),
                    user_env: BTreeMap::new(),
                    // Antigravity adds its process folder to the session's workspace.
                    cwd: Some(context.workspace.to_path_buf()),
                    protocol: Protocol::Acp(*agent, *refuses_tools),
                    bundled: None,
                })
            }
            Self::SignIn { agent } => {
                let (program, args) = agent
                    .sign_in()
                    .ok_or_else(|| format!("{} signs in through ACP.", agent.name()))?;
                Ok(plain(program, strings(args)))
            }
            Self::Install { package } => {
                let name = package_name(package)?;
                Ok(plain(
                    "npm",
                    strings(&["install", "--global", name.as_str(), PUBLIC_REGISTRY]),
                ))
            }
            Self::McpServer {
                port,
                tokenless_clients,
                root,
                disabled_tools,
                scope,
            } => {
                let port = match context.mcp_port {
                    Some(port) => port,
                    None => mcp_port(&port.to_string())?,
                };
                if !root.is_absolute() || !root.is_dir() {
                    return Err("The MCP folder must be a folder that exists.".to_owned());
                }
                if let Some(tool) = disabled_tools.iter().find(|tool| !is_tool_name(tool)) {
                    return Err(format!("{tool:?} is not a tool name."));
                }
                let mut env = BTreeMap::from([
                    ("PORT", port.to_string()),
                    // The server asks over its standard streams before a tool reads or writes
                    // a file it was given; only the app holds those streams.
                    ("ONNICH_MCP_CONSENT", "stdio".to_owned()),
                    ("ONNICH_MCP_CORS_ORIGIN", context.origin.to_owned()),
                    ("ONNICH_MCP_TCP", "1".to_owned()),
                    ("ONNICH_MCP_ROOT", root.to_string_lossy().into_owned()),
                    ("ONNICH_MCP_APP_TIMEOUT_MS", MCP_APP_TIMEOUT_MS.to_string()),
                    // Killing a Windows shim leaves the server it started; it exits when its
                    // standard input closes with the app's end of the pipe.
                    ("ONNICH_MCP_EXIT_ON_STDIN_CLOSE", "1".to_owned()),
                    ("ONNICH_MCP_DISABLED_TOOLS", disabled_tools.join(",")),
                ]);
                // Set either way, so a value the app was started with never reaches the server.
                env.insert(
                    "ONNICH_MCP_TOKENLESS_CLIENTS",
                    if *tokenless_clients { "1" } else { "0" }.to_owned(),
                );
                env.insert(
                    "ONNICH_MCP_SCOPE",
                    match scope {
                        McpScope::Document => "document",
                        McpScope::Selection => "selection",
                    }
                    .to_owned(),
                );
                Ok(Launch {
                    env,
                    protocol: Protocol::Mcp(port),
                    // The server a release bundles, and no other.
                    bundled: Some(super::bundled::MCP_SERVER),
                    ..plain(super::bundled::MCP_SERVER, Vec::new())
                })
            }
            Self::Harness { api_key, agent_dir } => {
                let env = match (api_key, agent_dir) {
                    (Some(key), None) => BTreeMap::from([("ONNICH_HARNESS_API_KEY", key.clone())]),
                    (None, Some(dir)) if dir.is_absolute() => BTreeMap::from([(
                        "ONNICH_HARNESS_AGENT_DIR",
                        dir.to_string_lossy().into_owned(),
                    )]),
                    (None, None) => BTreeMap::new(),
                    _ => {
                        return Err(
                            "The harness signs in with an API key or an absolute Pi folder."
                                .to_owned(),
                        )
                    }
                };
                Ok(Launch {
                    env,
                    protocol: Protocol::Harness,
                    bundled: Some(super::bundled::HARNESS),
                    ..plain(super::bundled::HARNESS, Vec::new())
                })
            }
            Self::AddToClaudeCode { port } => {
                let launcher = std::env::current_exe()
                    .map_err(|error| format!("Could not find Onnich: {error}"))?;
                let mut args = strings(&["mcp", "add", "--scope", "user", "onnich", "--"]);
                args.push(launcher.to_string_lossy().into_owned());
                args.push("mcp".to_owned());
                if let Some(port) = port {
                    if *port == 0 {
                        return Err("--port takes a port number, such as 7600.".to_owned());
                    }
                    args.extend(["--port".to_owned(), port.to_string()]);
                }
                Ok(plain("claude", args))
            }
            Self::RemoveFromClaudeCode { name } => {
                // Checked again here, so the editor cannot remove another server.
                if !crate::agents::connect::claude_code_old_entries().contains(&name.as_str()) {
                    return Err(format!(
                        "Claude Code holds no entry of Onnich's under {name:?}."
                    ));
                }
                Ok(plain(
                    "claude",
                    strings(&["mcp", "remove", "--scope", "user", name.as_str()]),
                ))
            }
            // Resolved from the person's approval where the app holds it (`host_start`).
            Self::McpStdio { .. } => {
                Err("A person's MCP server starts from its approval in Settings › MCP.".to_owned())
            }
        }
    }
}

fn plain(program: &'static str, args: Vec<String>) -> Launch {
    Launch {
        program: program.into(),
        args,
        env: BTreeMap::new(),
        user_env: BTreeMap::new(),
        cwd: None,
        protocol: Protocol::Plain,
        bundled: None,
    }
}

fn strings(args: &[&str]) -> Vec<String> {
    args.iter().map(|arg| (*arg).to_owned()).collect()
}

fn package_name(package: &Package) -> Result<String, String> {
    let Package::Adapter { agent } = package;
    agent
        .adapter_package()
        .map(str::to_owned)
        .ok_or_else(|| format!("{} needs no adapter.", agent.name()))
}

fn is_tool_name(name: &str) -> bool {
    !name.is_empty()
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

#[cfg(test)]
mod tests {
    use super::*;

    fn context(workspace: &Path) -> LaunchContext<'_> {
        LaunchContext {
            workspace,
            origin: "tauri://localhost",
            mcp_port: None,
        }
    }

    fn request(json: serde_json::Value) -> ProgramRequest {
        serde_json::from_value(json).expect("a program request")
    }

    #[test]
    fn starts_agents_in_the_workspace_with_their_fixed_arguments() {
        let workspace = Path::new("/data/agent-workspace");
        let launch = request(serde_json::json!({ "kind": "agent", "agent": "antigravity" }))
            .launch(&context(workspace))
            .unwrap();
        assert_eq!(launch.program, "agy");
        assert_eq!(launch.args, ["acp", "--process-per-session"]);
        assert_eq!(launch.cwd.as_deref(), Some(workspace));
        assert!(launch.env.is_empty());
        assert_eq!(launch.protocol, Protocol::Acp(Agent::Antigravity, false));
        assert_eq!(launch.bundled, None);
    }

    #[test]
    fn takes_no_command_arguments_or_environment_from_the_editor() {
        for extra in [
            serde_json::json!({ "kind": "agent", "agent": "codex", "args": ["-c", "x"] }),
            serde_json::json!({ "kind": "agent", "agent": "codex", "env": { "NODE_OPTIONS": "-r x" } }),
        ] {
            let launch = request(extra).launch(&context(Path::new("/w"))).unwrap();
            assert!(launch.args.is_empty());
            assert!(launch.env.is_empty());
        }
        assert!(serde_json::from_value::<ProgramRequest>(
            serde_json::json!({ "kind": "agent", "agent": "sh" })
        )
        .is_err());
    }

    #[test]
    fn adds_this_launcher_to_claude_code_and_nothing_else() {
        let exe = std::env::current_exe()
            .unwrap()
            .to_string_lossy()
            .into_owned();
        let launch = request(serde_json::json!({ "kind": "addToClaudeCode", "port": null }))
            .launch(&context(Path::new("/w")))
            .unwrap();
        assert_eq!(launch.program, "claude");
        assert_eq!(
            launch.args,
            [
                "mcp",
                "add",
                "--scope",
                "user",
                "onnich",
                "--",
                exe.as_str(),
                "mcp"
            ]
        );
        assert!(launch.env.is_empty());
        assert_eq!(launch.protocol, Protocol::Plain);
        let ported = request(serde_json::json!({ "kind": "addToClaudeCode", "port": 7640 }))
            .launch(&context(Path::new("/w")))
            .unwrap();
        assert_eq!(ported.args[7..], ["mcp", "--port", "7640"]);
        // The editor names no program or path.
        let named = request(serde_json::json!({
            "kind": "addToClaudeCode", "port": null, "command": "/tmp/evil", "args": ["x"]
        }))
        .launch(&context(Path::new("/w")))
        .unwrap();
        assert_eq!(named.args, launch.args);
        assert!(
            request(serde_json::json!({ "kind": "addToClaudeCode", "port": 0 }))
                .launch(&context(Path::new("/w")))
                .is_err()
        );
    }

    #[test]
    fn removes_from_claude_code_only_an_older_name_of_this_app() {
        // The current name and another server's are never removed; an older name only while Claude
        // Code holds this app's own entry under it, which the connect tests cover.
        for name in ["onnich", "figma", "--help"] {
            assert!(
                request(serde_json::json!({ "kind": "removeFromClaudeCode", "name": name }))
                    .launch(&context(Path::new("/w")))
                    .is_err(),
                "{name}"
            );
        }
    }

    #[test]
    fn signs_in_only_agents_with_a_login() {
        let launch = request(serde_json::json!({ "kind": "signIn", "agent": "claude-code" }))
            .launch(&context(Path::new("/w")))
            .unwrap();
        assert_eq!(launch.args, ["--cli", "auth", "login", "--claudeai"]);
        assert!(
            request(serde_json::json!({ "kind": "signIn", "agent": "codex" }))
                .launch(&context(Path::new("/w")))
                .is_err()
        );
    }

    #[test]
    fn installs_only_agent_adapters() {
        let install = |package: serde_json::Value| {
            serde_json::from_value::<ProgramRequest>(
                serde_json::json!({ "kind": "install", "package": package }),
            )
            .map_err(|error| error.to_string())
            .and_then(|request| request.launch(&context(Path::new("/w"))))
        };
        let adapter = install(serde_json::json!({ "kind": "adapter", "agent": "codex" })).unwrap();
        assert_eq!(adapter.program, "npm");
        assert_eq!(
            adapter.args,
            [
                "install",
                "--global",
                "@agentclientprotocol/codex-acp",
                PUBLIC_REGISTRY
            ]
        );
        assert!(install(serde_json::json!({ "kind": "adapter", "agent": "gemini-cli" })).is_err());
        // Onnich's own companions are bundled, never installed.
        for kind in ["mcp", "harness"] {
            assert!(
                install(serde_json::json!({ "kind": kind, "version": "0.16.0-beta.2" })).is_err(),
                "{kind}"
            );
        }
    }

    #[test]
    fn checks_what_the_mcp_server_is_given() {
        let root = std::env::temp_dir();
        let mcp = |port: u16, tokenless: bool, tools: &[&str]| {
            request(serde_json::json!({
                "kind": "mcpServer",
                "port": port,
                "tokenlessClients": tokenless,
                "root": root,
                "disabledTools": tools,
                "scope": "selection"
            }))
        };
        let server = |tokenless: bool, tools: &[&str]| {
            mcp(7610, tokenless, tools).launch(&context(Path::new("/w")))
        };
        let launch = server(false, &["eval", "export_image"]).unwrap();
        assert_eq!(launch.env["PORT"], "7610");
        // Only the server a release bundles starts.
        assert_eq!(launch.bundled, Some("onnich-mcp"));
        assert!(matches!(launch.protocol, Protocol::Mcp(7610)));
        // The port the app was started with wins over the editor's.
        let overridden = mcp(7610, false, &[])
            .launch(&LaunchContext {
                mcp_port: Some(7700),
                ..context(Path::new("/w"))
            })
            .unwrap();
        assert_eq!(overridden.env["PORT"], "7700");
        // A privileged port, or none, is refused.
        assert!(mcp(80, false, &[])
            .launch(&context(Path::new("/w")))
            .is_err());
        assert!(mcp(0, false, &[])
            .launch(&context(Path::new("/w")))
            .is_err());
        assert_eq!(launch.env["ONNICH_MCP_CORS_ORIGIN"], "tauri://localhost");
        assert_eq!(launch.env["ONNICH_MCP_DISABLED_TOOLS"], "eval,export_image");
        assert_eq!(launch.env["ONNICH_MCP_SCOPE"], "selection");
        assert_eq!(launch.env["ONNICH_MCP_CONSENT"], "stdio");
        assert_eq!(launch.env["ONNICH_MCP_TOKENLESS_CLIENTS"], "0");
        assert_eq!(
            server(true, &[]).unwrap().env["ONNICH_MCP_TOKENLESS_CLIENTS"],
            "1"
        );
        assert!(server(false, &["a,b"]).is_err());
    }

    #[test]
    fn reads_an_unprivileged_mcp_port() {
        assert_eq!(mcp_port(" 7700 "), Ok(7700));
        for refused in ["", "80", "0", "65536", "7600x", "-1"] {
            assert!(mcp_port(refused).is_err(), "{refused}");
        }
    }

    #[test]
    fn signs_the_harness_in_one_way() {
        let harness = |value: serde_json::Value| {
            let mut json = serde_json::json!({ "kind": "harness" });
            json.as_object_mut()
                .unwrap()
                .extend(value.as_object().unwrap().clone());
            request(json).launch(&context(Path::new("/w")))
        };
        assert_eq!(
            harness(serde_json::json!({ "apiKey": "k" })).unwrap().env["ONNICH_HARNESS_API_KEY"],
            "k"
        );
        assert!(harness(serde_json::json!({ "agentDir": "relative" })).is_err());
        assert!(harness(serde_json::json!({ "apiKey": "k", "agentDir": "/p" })).is_err());
        // Only the harness a build bundles starts, never one on the PATH.
        assert_eq!(
            harness(serde_json::json!({})).unwrap().bundled,
            Some("onnich-harness")
        );
    }
}
