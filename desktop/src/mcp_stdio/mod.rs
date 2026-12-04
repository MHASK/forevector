//! Forevector: `Tomadora mcp`, the command MCP clients such as Claude Code and Codex start to
//! design in Tomadora. It connects the client's standard streams to the MCP server of the app that
//! is running, found through the server's discovery file, so a client's settings name only this
//! program: no token to copy, and nothing to change when the app restarts and makes new tokens.
//! It never starts the app, and reaches the server only on this computer, with the client token,
//! which opens the MCP tools alone.

mod discovery;
mod proxy;

use std::io::Write;

use serde::Serialize;

const HELP: &str = "Usage: Tomadora mcp [--port <port>]

Connects an MCP client, over its standard input and output, to the Tomadora app running on this
computer. Add it to a client once; it keeps working after Tomadora restarts.

  claude mcp add --scope user tomadora -- <this program> mcp
  codex mcp add tomadora -- <this program> mcp

Options:
  --port <port>  The MCP port set in Tomadora's settings, when it is not 7600.
                 Without it, the most recently started Tomadora is used.
  -h, --help     Show this help.
";

#[derive(Debug, PartialEq, Eq)]
enum Command {
    Help,
    Serve { port: Option<u16> },
}

fn parse(args: &[String]) -> Result<Command, String> {
    let mut port = None;
    let mut rest = args.iter();
    while let Some(arg) = rest.next() {
        let value = match arg.as_str() {
            "-h" | "--help" => return Ok(Command::Help),
            "--port" => rest.next().map(String::as_str),
            other => match other.strip_prefix("--port=") {
                Some(value) => Some(value),
                None => {
                    return Err(format!(
                        "Unknown option {other:?}. See `Tomadora mcp --help`."
                    ))
                }
            },
        };
        port = Some(
            value
                .and_then(|text| text.parse::<u16>().ok())
                .filter(|port| *port > 0)
                .ok_or_else(|| "--port takes a port number, such as 7600.".to_owned())?,
        );
    }
    Ok(Command::Serve { port })
}

/// Runs the launcher when the app was started as `Tomadora mcp`, and returns its exit status;
/// None for any other start, which opens the app.
pub fn run_from_args() -> Option<i32> {
    let mut args = std::env::args_os().skip(1);
    if args.next()? != "mcp" {
        return None;
    }
    let rest: Vec<String> = args.map(|arg| arg.to_string_lossy().into_owned()).collect();
    Some(match parse(&rest) {
        Ok(Command::Help) => {
            let _ = std::io::stdout().write_all(HELP.as_bytes());
            0
        }
        Ok(Command::Serve { port }) => tauri::async_runtime::block_on(proxy::serve(port)),
        Err(message) => {
            eprintln!("{message}");
            2
        }
    })
}

/// The program MCP clients start, as Settings shows it.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpLauncher {
    /// This executable's full path.
    path: String,
    /// Whether macOS runs the app from a temporary copy until it is moved out of Downloads, so
    /// the path stops working once the app quits.
    temporary: bool,
}

fn launcher_at(path: String) -> McpLauncher {
    McpLauncher {
        temporary: path.contains("/AppTranslocation/"),
        path,
    }
}

#[tauri::command]
pub fn mcp_launcher() -> Result<McpLauncher, String> {
    let path = std::env::current_exe().map_err(|e| format!("Could not find Tomadora: {e}"))?;
    Ok(launcher_at(path.to_string_lossy().into_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|arg| (*arg).to_owned()).collect()
    }

    #[test]
    fn reads_the_port_and_refuses_what_it_does_not_know() {
        assert_eq!(parse(&[]), Ok(Command::Serve { port: None }));
        assert_eq!(
            parse(&args(&["--port", "7640"])),
            Ok(Command::Serve { port: Some(7640) })
        );
        assert_eq!(
            parse(&args(&["--port=7610"])),
            Ok(Command::Serve { port: Some(7610) })
        );
        assert_eq!(parse(&args(&["--help"])), Ok(Command::Help));
        assert!(parse(&args(&["--port"])).is_err());
        assert!(parse(&args(&["--port", "0"])).is_err());
        assert!(parse(&args(&["--port", "70000"])).is_err());
        assert!(parse(&args(&["--verbose"])).is_err());
    }

    #[test]
    fn notices_a_copy_macos_runs_from_until_the_app_is_moved() {
        assert!(
            launcher_at(
                "/private/var/folders/x/AppTranslocation/1/d/Tomadora.app/Contents/MacOS/Tomadora"
                    .to_owned()
            )
            .temporary
        );
        assert!(
            !launcher_at("/Applications/Tomadora.app/Contents/MacOS/Tomadora".to_owned()).temporary
        );
    }
}
