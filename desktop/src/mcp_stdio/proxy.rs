//! Carries an MCP client's messages, one JSON object per line on standard input and output, to
//! the app's server and back, over the Streamable HTTP transport its `/mcp` speaks. The client's
//! own `initialize` opens the session; when the app quits or restarts its server, the next call
//! finds the new one and opens a session there with that same `initialize`, so a client keeps
//! working across relaunches without being restarted.

use std::io::{BufRead, Write};
use std::sync::Arc;
use std::time::{Duration, Instant};

use reqwest::header::{ACCEPT, CONTENT_TYPE};
use reqwest::StatusCode;
use serde_json::{json, Value};

use super::discovery::{self, Server};

/// How long the launcher waits to reach a server before taking it for gone.
const CONNECT_TIMEOUT: Duration = Duration::from_secs(3);
/// How long a call waits for the app to come back, as a relaunch or a restarted server takes.
const RECONNECT_WAIT: Duration = Duration::from_secs(12);
const RECONNECT_POLL: Duration = Duration::from_millis(500);
/// How long closing the session may take once the client leaves.
const CLOSE_TIMEOUT: Duration = Duration::from_secs(2);
/// The id of the `initialize` the launcher sends itself to open a session again.
const REOPEN_ID: &str = "tomadora-reopen";
/// JSON-RPC's code for an error the server side defines.
const SERVER_ERROR: i64 = -32000;
const PARSE_ERROR: i64 = -32700;
const NOT_RUNNING: &str =
    "Tomadora is not open, or its MCP server is off. Open Tomadora, then try again.";

/// A session the launcher holds with the server.
#[derive(Clone, Debug)]
struct Session {
    server: Server,
    id: Option<String>,
    protocol: Option<String>,
}

/// What came back from one message.
enum Posted {
    /// The server answered; its messages, and a new session's id when it opened one.
    Answered {
        messages: Vec<Value>,
        session: Option<String>,
    },
    /// The message never reached a session: the server is gone, restarted, or took another
    /// token. It is safe to send again once a session is open.
    Lost(String),
    /// The server refused the message, or the connection broke after it was sent.
    Failed(String),
}

struct Bridge {
    http: reqwest::Client,
    /// The port the person named, or none to take the most recently started server.
    port: Option<u16>,
    /// The client's `initialize`, sent again to open a session on a restarted server.
    initialize: tokio::sync::Mutex<Option<Value>>,
    /// Held while a session opens, so concurrent calls share one.
    session: tokio::sync::Mutex<Option<Session>>,
    out: parking_lot::Mutex<std::io::Stdout>,
}

/// Runs until the client closes standard input; the exit status.
pub async fn serve(port: Option<u16>) -> i32 {
    let http = match reqwest::Client::builder()
        .no_proxy()
        .connect_timeout(CONNECT_TIMEOUT)
        .build()
    {
        Ok(http) => http,
        Err(error) => {
            eprintln!("Could not start the MCP connection: {error}");
            return 1;
        }
    };
    let bridge = Arc::new(Bridge {
        http,
        port,
        initialize: tokio::sync::Mutex::new(None),
        session: tokio::sync::Mutex::new(None),
        out: parking_lot::Mutex::new(std::io::stdout()),
    });
    let (lines, mut incoming) = tokio::sync::mpsc::unbounded_channel::<String>();
    // Standard input blocks, so a thread of its own reads it.
    std::thread::spawn(move || {
        for line in std::io::stdin().lock().lines() {
            let Ok(line) = line else { break };
            if lines.send(line).is_err() {
                break;
            }
        }
    });
    while let Some(line) = incoming.recv().await {
        if line.trim().is_empty() {
            continue;
        }
        let Ok(message) = serde_json::from_str::<Value>(&line) else {
            bridge.write(&error_reply(
                Value::Null,
                PARSE_ERROR,
                "The message is not JSON.",
            ));
            continue;
        };
        match kind(&message) {
            Kind::Initialize => bridge.open_for_client(message).await,
            // Calls run side by side, as a client may wait on several at once.
            Kind::Request => {
                let bridge = Arc::clone(&bridge);
                tauri::async_runtime::spawn(async move { bridge.forward(message).await });
            }
            // Notifications and answers keep their order.
            Kind::Other => bridge.forward(message).await,
        }
    }
    bridge.close().await;
    0
}

#[derive(Debug, PartialEq, Eq)]
enum Kind {
    Initialize,
    Request,
    Other,
}

fn kind(message: &Value) -> Kind {
    let method = message.get("method").and_then(Value::as_str);
    match (method, message.get("id")) {
        (Some("initialize"), Some(_)) => Kind::Initialize,
        (Some(_), Some(_)) => Kind::Request,
        _ => Kind::Other,
    }
}

/// A JSON-RPC error answering the request `id`.
fn error_reply(id: Value, code: i64, message: &str) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } })
}

/// The messages in a response body: one JSON message, a batch of them, or an event stream's
/// `data` lines, one message per event.
fn messages_in(body: &str, event_stream: bool) -> Vec<Value> {
    if !event_stream {
        return match serde_json::from_str::<Value>(body) {
            Ok(Value::Array(batch)) => batch,
            Ok(message) => vec![message],
            Err(_) => Vec::new(),
        };
    }
    let mut messages = Vec::new();
    let mut data = String::new();
    for line in body.lines().chain(std::iter::once("")) {
        if line.is_empty() {
            if let Ok(message) = serde_json::from_str::<Value>(&data) {
                messages.push(message);
            }
            data.clear();
        } else if let Some(rest) = line.strip_prefix("data:") {
            if !data.is_empty() {
                data.push('\n');
            }
            data.push_str(rest.strip_prefix(' ').unwrap_or(rest));
        }
    }
    messages
}

/// The protocol version an `initialize` answer settled on.
fn protocol_of(messages: &[Value]) -> Option<String> {
    messages.iter().find_map(|message| {
        message
            .get("result")?
            .get("protocolVersion")?
            .as_str()
            .map(str::to_owned)
    })
}

fn mcp_url(port: u16) -> String {
    format!("http://127.0.0.1:{port}/mcp")
}

impl Bridge {
    fn write(&self, message: &Value) {
        let mut line = message.to_string();
        line.push('\n');
        let mut out = self.out.lock();
        if out
            .write_all(line.as_bytes())
            .and_then(|()| out.flush())
            .is_err()
        {
            // The client is gone; the read loop ends with its standard input.
            eprintln!("Could not write to the MCP client.");
        }
    }

    fn write_all(&self, messages: &[Value]) {
        for message in messages {
            self.write(message);
        }
    }

    async fn post(&self, session: &Session, message: &Value) -> Posted {
        let mut request = self
            .http
            .post(mcp_url(session.server.port))
            .header(CONTENT_TYPE, "application/json")
            .header(ACCEPT, "application/json, text/event-stream")
            .body(message.to_string());
        if let Some(token) = &session.server.token {
            request = request.bearer_auth(token);
        }
        if let Some(id) = &session.id {
            request = request.header("mcp-session-id", id);
        }
        if let Some(protocol) = &session.protocol {
            request = request.header("mcp-protocol-version", protocol);
        }
        let response = match request.send().await {
            Ok(response) => response,
            // Nothing reached the server: it is safe to send again.
            Err(error) if error.is_connect() => return Posted::Lost(error.to_string()),
            Err(error) => return Posted::Failed(error.to_string()),
        };
        let status = response.status();
        let header = |name: &str| {
            response
                .headers()
                .get(name)
                .and_then(|value| value.to_str().ok())
                .map(str::to_owned)
        };
        let opened = header("mcp-session-id");
        let event_stream = header(CONTENT_TYPE.as_str())
            .is_some_and(|value| value.starts_with("text/event-stream"));
        let body = match response.text().await {
            Ok(body) => body,
            Err(error) => return Posted::Failed(error.to_string()),
        };
        match status {
            status if status.is_success() => Posted::Answered {
                messages: messages_in(&body, event_stream),
                session: opened,
            },
            // The session ended with a server that restarted, the server took a new token, or
            // it is on its way out: none of them ran the message.
            StatusCode::NOT_FOUND | StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => {
                Posted::Lost(format!("HTTP {status}"))
            }
            StatusCode::SERVICE_UNAVAILABLE if body.contains("shutting down") => {
                Posted::Lost(format!("HTTP {status}"))
            }
            _ => Posted::Failed(format!(
                "Tomadora's MCP server answered HTTP {status}: {body}"
            )),
        }
    }

    /// Opens a session on the running server with `initialize`, and its answer.
    async fn open(&self, initialize: &Value) -> Result<(Session, Vec<Value>), String> {
        let port = self.port;
        let server = tauri::async_runtime::spawn_blocking(move || discovery::find(port))
            .await
            .ok()
            .flatten()
            .ok_or_else(|| NOT_RUNNING.to_owned())?;
        let fresh = Session {
            server,
            id: None,
            protocol: None,
        };
        match self.post(&fresh, initialize).await {
            Posted::Answered { messages, session } => {
                let protocol = protocol_of(&messages);
                Ok((
                    Session {
                        id: session,
                        protocol,
                        ..fresh
                    },
                    messages,
                ))
            }
            Posted::Lost(reason) | Posted::Failed(reason) => Err(reason),
        }
    }

    /// The client's `initialize`: kept for opening sessions again, and answered from the server.
    async fn open_for_client(&self, message: Value) {
        *self.initialize.lock().await = Some(message.clone());
        let mut slot = self.session.lock().await;
        match self.open(&message).await {
            Ok((session, messages)) => {
                *slot = Some(session);
                self.write_all(&messages);
            }
            Err(reason) => {
                let id = message.get("id").cloned().unwrap_or(Value::Null);
                self.write(&error_reply(id, SERVER_ERROR, &reason));
            }
        }
    }

    /// The open session, opening one on the running server after the last one was lost; waits a
    /// while for the app to come back.
    async fn session(&self) -> Result<Session, String> {
        let mut slot = self.session.lock().await;
        if let Some(session) = slot.as_ref() {
            return Ok(session.clone());
        }
        let Some(mut initialize) = self.initialize.lock().await.clone() else {
            return Err("The MCP client has not initialized the connection.".to_owned());
        };
        initialize["id"] = json!(REOPEN_ID);
        let give_up = Instant::now() + RECONNECT_WAIT;
        loop {
            match self.open(&initialize).await {
                Ok((session, _)) => {
                    let initialized =
                        json!({ "jsonrpc": "2.0", "method": "notifications/initialized" });
                    if let Posted::Failed(reason) | Posted::Lost(reason) =
                        self.post(&session, &initialized).await
                    {
                        eprintln!("Tomadora did not take the reopened session: {reason}");
                    }
                    eprintln!("Reconnected to Tomadora on port {}.", session.server.port);
                    *slot = Some(session.clone());
                    return Ok(session);
                }
                Err(reason) if Instant::now() >= give_up => return Err(reason),
                Err(_) => tokio::time::sleep(RECONNECT_POLL).await,
            }
        }
    }

    /// Forgets `lost`, unless another call already opened a newer session.
    async fn forget(&self, lost: &Session) {
        let mut slot = self.session.lock().await;
        if slot
            .as_ref()
            .is_some_and(|current| current.id == lost.id && current.server == lost.server)
        {
            *slot = None;
        }
    }

    /// Sends a client message on, answering a request with an error when it cannot.
    async fn forward(&self, message: Value) {
        let id = message.get("id").cloned();
        let fail = |reason: &str| match (&id, kind(&message)) {
            (Some(id), Kind::Request | Kind::Initialize) => {
                self.write(&error_reply(id.clone(), SERVER_ERROR, reason));
            }
            _ => eprintln!("Could not pass a message to Tomadora: {reason}"),
        };
        // Once more after a lost session, on the session opened in its place.
        for attempt in 0..2 {
            let session = match self.session().await {
                Ok(session) => session,
                Err(reason) => return fail(&reason),
            };
            match self.post(&session, &message).await {
                Posted::Answered { messages, .. } => return self.write_all(&messages),
                Posted::Lost(reason) => {
                    self.forget(&session).await;
                    if attempt == 1 {
                        return fail(&reason);
                    }
                }
                Posted::Failed(reason) => return fail(&reason),
            }
        }
    }

    /// Ends the session once the client leaves, so it does not hold one of the server's places.
    async fn close(&self) {
        let Some(session) = self.session.lock().await.take() else {
            return;
        };
        let Some(id) = &session.id else { return };
        let mut request = self
            .http
            .delete(mcp_url(session.server.port))
            .header("mcp-session-id", id)
            .timeout(CLOSE_TIMEOUT);
        if let Some(token) = &session.server.token {
            request = request.bearer_auth(token);
        }
        let _ = request.send().await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tells_initialize_and_requests_from_notifications_and_answers() {
        assert_eq!(
            kind(&json!({"jsonrpc":"2.0","id":0,"method":"initialize","params":{}})),
            Kind::Initialize
        );
        assert_eq!(
            kind(&json!({"jsonrpc":"2.0","id":"a","method":"tools/call"})),
            Kind::Request
        );
        assert_eq!(
            kind(&json!({"jsonrpc":"2.0","method":"notifications/initialized"})),
            Kind::Other
        );
        assert_eq!(
            kind(&json!({"jsonrpc":"2.0","id":3,"result":{}})),
            Kind::Other
        );
    }

    #[test]
    fn reads_json_bodies_batches_and_event_streams() {
        assert_eq!(
            messages_in(r#"{"jsonrpc":"2.0","id":1,"result":{}}"#, false),
            vec![json!({"jsonrpc":"2.0","id":1,"result":{}})]
        );
        assert_eq!(messages_in(r#"[{"id":1},{"id":2}]"#, false).len(), 2);
        assert!(messages_in("", false).is_empty());
        let stream =
            "event: message\ndata: {\"id\":1,\ndata: \"result\":{}}\n\nid: 7\ndata: {\"id\":2}\n";
        assert_eq!(
            messages_in(stream, true),
            vec![json!({"id":1,"result":{}}), json!({"id":2})]
        );
    }

    #[test]
    fn keeps_the_protocol_the_server_settled_on() {
        let answer = json!({"jsonrpc":"2.0","id":0,"result":{"protocolVersion":"2025-06-18"}});
        assert_eq!(protocol_of(&[answer]), Some("2025-06-18".to_owned()));
        assert_eq!(protocol_of(&[json!({"id":0,"error":{}})]), None);
    }

    #[test]
    fn answers_a_request_it_cannot_carry_with_an_error() {
        assert_eq!(
            error_reply(json!(4), SERVER_ERROR, NOT_RUNNING),
            json!({"jsonrpc":"2.0","id":4,"error":{"code":-32000,"message":NOT_RUNNING}})
        );
    }
}
