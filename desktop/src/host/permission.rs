//! The questions agents ask the person, and the window that asks them. Only the app opens the
//! window, under a label no other window can take, and only that window can answer: the editor
//! hears that an agent is waiting, never the question's handle.
//!
//! Forevector: the window is off (`ASK_IN_WINDOW`), so nothing covers the file: each question is
//! a card in the editor's agent chat (`src/app/forevector/asks`). The app still decides: the
//! editor reads the questions waiting with `permission_pending`, each with a token of its own, and
//! answers one with `permission_reply`, which takes the answer once, only with that question's
//! token, only with one of the question's own options, and only until the question expires
//! (`QUESTION_EXPIRY`). Every answer is written to `permission-answers.log` in the app's data
//! folder, which the editor cannot write, and the agent waits until the person answers.

use parking_lot::Mutex;
use std::collections::HashSet;
use std::io::Write as _;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant, SystemTime};

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, Runtime, WebviewUrl, WebviewWindowBuilder};
use tokio::sync::oneshot;

/// The permission window's label, which its capability and the answer command check.
pub const WINDOW: &str = "permission";
/// What the window hears when the questions change.
const CHANGED_EVENT: &str = "permission:changed";

/// Forevector: whether questions go to the native window, as upstream asks them. Off: the editor
/// shows each as a card in its agent chat and answers through `permission_reply`.
const ASK_IN_WINDOW: bool = false;
/// Forevector: what the editor hears when the questions change.
const ASKED_EVENT: &str = "permission:asked";
/// Forevector: how long a question waits for the person before it is refused. The card asks
/// quietly and the agent waits meanwhile, so it waits longer than the window's minute did.
pub const QUESTION_EXPIRY: Duration = Duration::from_secs(30 * 60);
/// Forevector: the answer that allows a mode, a file, or a work step.
const ALLOW: &str = "allow";
/// Forevector: the file in the app's data folder every answer is added to.
const ANSWER_LOG: &str = "permission-answers.log";

/// What an agent asks.
#[derive(Clone, Debug, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Question {
    /// To run a tool: the request's `toolCall` and `options`, as ACP sends them.
    Tool { agent: String, params: Value },
    /// To switch to a mode in which it runs tools without asking.
    Mode { agent: String, mode: String },
    /// For an OpenPencil tool to read or write a file the caller named. `client` is the MCP
    /// client's own name, empty when it gave none.
    File {
        client: String,
        tool: String,
        write: bool,
        path: String,
    },
    /// Forevector: for an agent outside the app, working through the MCP server's work tools, to
    /// take a step on Home's files and tasks the person allows first
    /// (`src/app/forevector/work/tools/risk.ts`). `action` is the step as a sentence, `detail`
    /// what it touches.
    Work {
        agent: String,
        action: String,
        detail: Vec<String>,
    },
}

impl Question {
    /// Forevector: whether `option` is an answer this question offers: one of a tool request's
    /// own options, or `allow` for the others.
    fn offers(&self, option: &str) -> bool {
        match self {
            Self::Tool { params, .. } => params
                .get("options")
                .and_then(Value::as_array)
                .is_some_and(|options| {
                    options
                        .iter()
                        .any(|entry| entry.get("optionId").and_then(Value::as_str) == Some(option))
                }),
            Self::Mode { .. } | Self::File { .. } | Self::Work { .. } => option == ALLOW,
        }
    }

    /// Forevector: what the answer log records about the question, without the tool's input.
    fn logged(&self) -> Value {
        match self {
            Self::Tool { agent, params } => serde_json::json!({
                "kind": "tool",
                "agent": agent,
                "title": params.get("toolCall").and_then(|call| call.get("title")),
                "toolKind": params.get("toolCall").and_then(|call| call.get("kind")),
            }),
            Self::Mode { agent, mode } => {
                serde_json::json!({ "kind": "mode", "agent": agent, "mode": mode })
            }
            Self::File {
                client,
                tool,
                write,
                path,
            } => serde_json::json!({
                "kind": "file", "client": client, "tool": tool, "write": write, "path": path,
            }),
            Self::Work { agent, action, .. } => {
                serde_json::json!({ "kind": "work", "agent": agent, "action": action })
            }
        }
    }
}

/// The person's answer.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Reply {
    /// One of the tool request's options, or `allow` for a mode.
    Chose(String),
    /// Refused: the window closed, the question timed out, or the person declined.
    Refused,
    /// The turn that asked was stopped.
    Cancelled,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Shown {
    id: u64,
    #[serde(flatten)]
    question: Question,
}

/// Forevector: a question as the editor's chat card shows it: what the window shows, the token
/// that answers it, and how long it has left.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Asked {
    #[serde(flatten)]
    shown: Shown,
    token: String,
    expires_in_ms: u64,
}

/// Forevector: why the editor's answer was not taken.
#[derive(Debug, PartialEq, Eq)]
pub enum NotTaken {
    /// The question no longer waits: answered, withdrawn, or refused once it expired.
    Gone,
    /// The token is not the question's.
    Token,
    /// The question waited too long and was refused.
    Expired,
    /// Not one of the answers the question offers.
    Option,
}

impl std::fmt::Display for NotTaken {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Self::Gone => "The agent no longer waits for this answer.",
            Self::Token => "This answer is not for that question.",
            Self::Expired => "The question waited too long and was refused.",
            Self::Option => "That is not one of the question's answers.",
        })
    }
}

/// Forevector: an answer the editor gave, as the log keeps it.
#[derive(Debug)]
pub struct Answered {
    id: u64,
    question: Question,
    reply: Reply,
}

struct Pending {
    shown: Shown,
    process: u32,
    session: String,
    reply: oneshot::Sender<Reply>,
    /// Forevector: what the editor answers this question with, and when it was asked.
    token: String,
    asked: Instant,
}

#[derive(Default)]
struct Queue {
    pending: Vec<Pending>,
    /// The programs that ended, whose questions are cancelled however late they come in.
    /// Program ids are never reused.
    ended: HashSet<u32>,
}

#[derive(Default)]
pub struct Permissions {
    next: AtomicU64,
    queue: Mutex<Queue>,
}

/// Forevector: a token no one can guess, so an answer reaches only the question it was shown for.
fn new_token() -> String {
    let mut bytes = [0u8; 16];
    if getrandom::fill(&mut bytes).is_err() {
        // Without randomness no answer can be told apart: the question is refused when answered.
        return String::new();
    }
    hex::encode(bytes)
}

impl Permissions {
    /// Queues a question from `process` and shows the window; the reply settles once answered.
    pub fn ask<R: Runtime>(
        &self,
        app: &AppHandle<R>,
        question: Question,
        process: u32,
        session: String,
    ) -> (u64, oneshot::Receiver<Reply>) {
        let asked = self.queue_question(question, process, session, Instant::now());
        notify(app);
        asked
    }

    /// Forevector: queues a question, as `ask` does, without telling anyone.
    fn queue_question(
        &self,
        question: Question,
        process: u32,
        session: String,
        now: Instant,
    ) -> (u64, oneshot::Receiver<Reply>) {
        let id = self.next.fetch_add(1, Ordering::Relaxed);
        let (reply, answer) = oneshot::channel();
        let mut queue = self.queue.lock();
        // A program that ended between reading its request and asking gets no question.
        if queue.ended.contains(&process) {
            let _ = reply.send(Reply::Cancelled);
            return (id, answer);
        }
        queue.pending.push(Pending {
            shown: Shown { id, question },
            process,
            session,
            reply,
            token: new_token(),
            asked: now,
        });
        (id, answer)
    }

    /// A program ended: what it asks, now or later, is cancelled.
    pub fn ended<R: Runtime>(&self, app: &AppHandle<R>, process: u32) {
        self.queue.lock().ended.insert(process);
        self.cancel(app, process, None);
    }

    /// Settles the question `id`, if it still waits.
    pub fn settle<R: Runtime>(&self, app: &AppHandle<R>, id: u64, reply: Reply) {
        self.settle_where(app, reply, |pending| pending.shown.id == id);
    }

    /// Cancels what `process` asks, in one session or all of them.
    pub fn cancel<R: Runtime>(&self, app: &AppHandle<R>, process: u32, session: Option<&str>) {
        self.settle_where(app, Reply::Cancelled, |pending| {
            pending.process == process && session.is_none_or(|session| pending.session == session)
        });
    }

    fn settle_where<R: Runtime>(
        &self,
        app: &AppHandle<R>,
        reply: Reply,
        matches: impl Fn(&Pending) -> bool,
    ) {
        if !self.settle_matching(reply, matches) {
            return;
        }
        // Forevector: the editor's chat hears of the change, which takes the card away.
        let _ = app.emit_to(super::EDITOR_WINDOW, ASKED_EVENT, ());
        if !ASK_IN_WINDOW {
            return;
        }
        // The window hears of the change, and hides once nothing waits: it stays loaded, so the
        // next question shows at once.
        let _ = app.emit_to(WINDOW, CHANGED_EVENT, ());
        if self.queue.lock().pending.is_empty() {
            if let Some(window) = app.get_webview_window(WINDOW) {
                let _ = window.hide();
            }
        }
    }

    /// Forevector: settles the questions that match, telling no one; whether any did.
    fn settle_matching(&self, reply: Reply, matches: impl Fn(&Pending) -> bool) -> bool {
        let settled: Vec<Pending> = {
            let mut queue = self.queue.lock();
            let (settled, kept) = std::mem::take(&mut queue.pending)
                .into_iter()
                .partition(matches);
            queue.pending = kept;
            settled
        };
        let any = !settled.is_empty();
        for pending in settled {
            let _ = pending.reply.send(reply.clone());
        }
        any
    }

    /// The person closed the window: what it asked is refused. The app only ever hides it.
    fn closed(&self) {
        let refused = std::mem::take(&mut self.queue.lock().pending);
        for pending in refused {
            let _ = pending.reply.send(Reply::Refused);
        }
    }

    fn shown(&self) -> Vec<Shown> {
        self.queue
            .lock()
            .pending
            .iter()
            .map(|pending| pending.shown.clone())
            .collect()
    }

    /// Forevector: refuses the questions that waited past `QUESTION_EXPIRY` at `now`; whether
    /// any did.
    fn expire(&self, now: Instant) -> bool {
        self.settle_matching(Reply::Refused, |pending| {
            now.saturating_duration_since(pending.asked) >= QUESTION_EXPIRY
        })
    }

    /// Forevector: the questions waiting at `now`, oldest first, each with its token.
    fn pending_at(&self, now: Instant) -> Vec<Asked> {
        self.queue
            .lock()
            .pending
            .iter()
            .map(|pending| Asked {
                shown: pending.shown.clone(),
                token: pending.token.clone(),
                expires_in_ms: QUESTION_EXPIRY
                    .saturating_sub(now.saturating_duration_since(pending.asked))
                    .as_millis()
                    .try_into()
                    .unwrap_or(u64::MAX),
            })
            .collect()
    }

    /// Forevector: takes the editor's answer to the question `id`: one of its options, or none
    /// to refuse it. The question settles once, with its own token only, and only before it
    /// expires; a question that expired is refused.
    fn answer_with(
        &self,
        id: u64,
        token: &str,
        option: Option<String>,
        now: Instant,
    ) -> Result<Answered, NotTaken> {
        let pending = {
            let mut queue = self.queue.lock();
            let index = queue
                .pending
                .iter()
                .position(|pending| pending.shown.id == id)
                .ok_or(NotTaken::Gone)?;
            let pending = &queue.pending[index];
            if pending.token.is_empty() || pending.token != token {
                return Err(NotTaken::Token);
            }
            let expired = now.saturating_duration_since(pending.asked) >= QUESTION_EXPIRY;
            let offered = option
                .as_deref()
                .is_none_or(|option| pending.shown.question.offers(option));
            if !expired && !offered {
                return Err(NotTaken::Option);
            }
            let pending = queue.pending.remove(index);
            if expired {
                let _ = pending.reply.send(Reply::Refused);
                return Err(NotTaken::Expired);
            }
            pending
        };
        let reply = option.map_or(Reply::Refused, Reply::Chose);
        let _ = pending.reply.send(reply.clone());
        Ok(Answered {
            id,
            question: pending.shown.question,
            reply,
        })
    }
}

/// Forevector: tells the editor the questions changed, and the window too while it asks.
fn notify<R: Runtime>(app: &AppHandle<R>) {
    let _ = app.emit_to(super::EDITOR_WINDOW, ASKED_EVENT, ());
    if ASK_IN_WINDOW {
        show(app);
    }
}

/// Tells the window the questions changed, opening it first if it is not there. The page shows
/// the window itself once it has drawn the question and fitted the window to it
/// (`usePermissionWindow` in `src/app/shell/permission/window.ts`), so the person never sees it
/// empty or at the wrong size.
fn show<R: Runtime>(app: &AppHandle<R>) {
    if app.get_webview_window(WINDOW).is_some() {
        let _ = app.emit_to(WINDOW, CHANGED_EVENT, ());
        return;
    }
    // At its smallest the answers stay in view and the rest scrolls.
    // Forevector: titled with the product's name.
    let built =
        WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::App("pages/permission.html".into()))
            .title("Tomadora")
            .inner_size(460.0, 240.0)
            .min_inner_size(380.0, 160.0)
            .always_on_top(true)
            .center()
            .visible(false)
            .build();
    match built {
        Ok(window) => {
            let app = app.clone();
            window.on_window_event(move |event| {
                if matches!(event, tauri::WindowEvent::Destroyed) {
                    app.state::<Permissions>().closed();
                }
            });
        }
        // Another ask opened it first: that window shows every question.
        Err(_) if app.get_webview_window(WINDOW).is_some() => {
            let _ = app.emit_to(WINDOW, CHANGED_EVENT, ());
        }
        Err(error) => {
            eprintln!("[permission] could not open the window: {error}");
            app.state::<Permissions>()
                .settle_where(app, Reply::Refused, |_| true);
        }
    }
}

fn from_window<R: Runtime>(webview: &tauri::Webview<R>) -> Result<(), String> {
    if webview.label() == WINDOW {
        Ok(())
    } else {
        Err("Only the permission window answers agents.".to_owned())
    }
}

/// The questions waiting, oldest first.
#[tauri::command]
pub fn permission_questions<R: Runtime>(
    webview: tauri::Webview<R>,
    permissions: tauri::State<'_, Permissions>,
) -> Result<Vec<Shown>, String> {
    from_window(&webview)?;
    Ok(permissions.shown())
}

/// Answers the question `id` with one of its options, or refuses it with none.
#[tauri::command]
pub fn permission_answer<R: Runtime>(
    app: AppHandle<R>,
    webview: tauri::Webview<R>,
    permissions: tauri::State<'_, Permissions>,
    id: u64,
    option: Option<String>,
) -> Result<(), String> {
    from_window(&webview)?;
    permissions.settle(&app, id, option.map_or(Reply::Refused, Reply::Chose));
    Ok(())
}

/// Forevector: only the editor's window reads and answers the questions its chat shows.
fn from_editor<R: Runtime>(webview: &tauri::Webview<R>) -> Result<(), String> {
    if webview.label() == super::EDITOR_WINDOW {
        Ok(())
    } else {
        Err("Only the editor answers agents.".to_owned())
    }
}

/// Forevector: the questions waiting, oldest first, each with the token that answers it; those
/// that waited too long are refused first.
#[tauri::command]
pub fn permission_pending<R: Runtime>(
    app: AppHandle<R>,
    webview: tauri::Webview<R>,
    permissions: tauri::State<'_, Permissions>,
) -> Result<Vec<Asked>, String> {
    from_editor(&webview)?;
    let now = Instant::now();
    if permissions.expire(now) {
        let _ = app.emit_to(super::EDITOR_WINDOW, ASKED_EVENT, ());
    }
    Ok(permissions.pending_at(now))
}

/// Forevector: the person's answer from the chat's card: one of the question's options, or none
/// to refuse it, with the token the question was shown with. Taken once, then logged.
#[tauri::command]
pub fn permission_reply<R: Runtime>(
    app: AppHandle<R>,
    webview: tauri::Webview<R>,
    permissions: tauri::State<'_, Permissions>,
    id: u64,
    token: String,
    option: Option<String>,
) -> Result<(), String> {
    from_editor(&webview)?;
    let taken = permissions.answer_with(id, &token, option, Instant::now());
    // Taken or expired, the question went: the chat takes its card away.
    if matches!(taken, Ok(_) | Err(NotTaken::Expired)) {
        let _ = app.emit_to(super::EDITOR_WINDOW, ASKED_EVENT, ());
    }
    let answered = taken.map_err(|reason| reason.to_string())?;
    log_answer(&app, &answered);
    Ok(())
}

/// Forevector: the line the answer log keeps for an answer.
fn answer_line(answered: &Answered, at: SystemTime) -> String {
    let at_ms = at
        .duration_since(SystemTime::UNIX_EPOCH)
        .map_or(0, |since| since.as_millis());
    let answer = match &answered.reply {
        Reply::Chose(option) => option.as_str(),
        Reply::Refused => "refused",
        Reply::Cancelled => "cancelled",
    };
    serde_json::json!({
        "at": at_ms,
        "id": answered.id,
        "question": answered.question.logged(),
        "answer": answer,
        "from": "chat",
    })
    .to_string()
}

/// Forevector: adds the answer to the log in the app's data folder.
fn log_answer<R: Runtime>(app: &AppHandle<R>, answered: &Answered) {
    let line = answer_line(answered, SystemTime::now());
    eprintln!("[permission] answered: {line}");
    let Ok(folder) = app.path().app_data_dir() else {
        return;
    };
    let written = std::fs::create_dir_all(&folder).and_then(|()| {
        std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(folder.join(ANSWER_LOG))
            .and_then(|mut file| writeln!(file, "{line}"))
    });
    if let Err(error) = written {
        eprintln!("[permission] could not log the answer: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tool() -> Question {
        Question::Tool {
            agent: "Claude".to_owned(),
            params: serde_json::json!({
                "toolCall": { "toolCallId": "call-1", "title": "Run ls", "kind": "execute" },
                "options": [
                    { "optionId": "allow-once", "name": "Allow", "kind": "allow_once" },
                    { "optionId": "reject-once", "name": "Reject", "kind": "reject_once" }
                ]
            }),
        }
    }

    fn file() -> Question {
        Question::File {
            client: "claude-code".to_owned(),
            tool: "save_document".to_owned(),
            write: true,
            path: "/Users/me/a.fig".to_owned(),
        }
    }

    fn token_of(permissions: &Permissions, id: u64, now: Instant) -> String {
        permissions
            .pending_at(now)
            .into_iter()
            .find(|asked| asked.shown.id == id)
            .map(|asked| asked.token)
            .unwrap()
    }

    #[test]
    fn takes_an_answer_once_with_the_questions_own_token() {
        let permissions = Permissions::default();
        let now = Instant::now();
        let (id, mut reply) = permissions.queue_question(tool(), 1, "s".to_owned(), now);
        let token = token_of(&permissions, id, now);
        assert_eq!(token.len(), 32);

        assert_eq!(
            permissions
                .answer_with(id, "not-the-token", Some("allow-once".to_owned()), now)
                .unwrap_err(),
            NotTaken::Token
        );
        let answered = permissions
            .answer_with(id, &token, Some("allow-once".to_owned()), now)
            .unwrap();
        assert_eq!(answered.reply, Reply::Chose("allow-once".to_owned()));
        assert_eq!(
            reply.try_recv().unwrap(),
            Reply::Chose("allow-once".to_owned())
        );
        // The same answer again finds nothing waiting.
        assert_eq!(
            permissions
                .answer_with(id, &token, Some("allow-once".to_owned()), now)
                .unwrap_err(),
            NotTaken::Gone
        );
        assert!(permissions.pending_at(now).is_empty());
    }

    #[test]
    fn takes_only_the_answers_a_question_offers() {
        let permissions = Permissions::default();
        let now = Instant::now();
        let (tool_id, _tool_reply) = permissions.queue_question(tool(), 1, String::new(), now);
        let (file_id, mut file_reply) = permissions.queue_question(file(), 2, String::new(), now);
        let tool_token = token_of(&permissions, tool_id, now);
        let file_token = token_of(&permissions, file_id, now);
        assert_ne!(tool_token, file_token);

        // A tool request takes one of its own options only, and a file only "allow".
        assert_eq!(
            permissions
                .answer_with(tool_id, &tool_token, Some("allow".to_owned()), now)
                .unwrap_err(),
            NotTaken::Option
        );
        assert_eq!(
            permissions
                .answer_with(file_id, &file_token, Some("allow-always".to_owned()), now)
                .unwrap_err(),
            NotTaken::Option
        );
        // An answer refused for its option leaves the question waiting.
        assert_eq!(permissions.pending_at(now).len(), 2);
        // Another question's token does not answer this one.
        assert_eq!(
            permissions
                .answer_with(file_id, &tool_token, Some("allow".to_owned()), now)
                .unwrap_err(),
            NotTaken::Token
        );
        // No option refuses.
        let refused = permissions
            .answer_with(file_id, &file_token, None, now)
            .unwrap();
        assert_eq!(refused.reply, Reply::Refused);
        assert_eq!(file_reply.try_recv().unwrap(), Reply::Refused);
    }

    #[test]
    fn refuses_a_question_once_it_expires() {
        let permissions = Permissions::default();
        let asked = Instant::now();
        let (id, mut reply) = permissions.queue_question(file(), 1, String::new(), asked);
        let token = token_of(&permissions, id, asked);

        // Just before it expires, it still waits, with the time it has left.
        let before = asked + QUESTION_EXPIRY - Duration::from_secs(1);
        assert!(!permissions.expire(before));
        assert_eq!(permissions.pending_at(before)[0].expires_in_ms, 1000);

        // An answer once it expired is not taken, and the agent hears it refused.
        let after = asked + QUESTION_EXPIRY;
        assert_eq!(
            permissions
                .answer_with(id, &token, Some("allow".to_owned()), after)
                .unwrap_err(),
            NotTaken::Expired
        );
        assert_eq!(reply.try_recv().unwrap(), Reply::Refused);
        assert!(permissions.pending_at(after).is_empty());
    }

    #[test]
    fn expiring_refuses_only_the_questions_that_waited_too_long() {
        let permissions = Permissions::default();
        let start = Instant::now();
        let (old, mut old_reply) = permissions.queue_question(file(), 1, String::new(), start);
        let later = start + Duration::from_secs(600);
        let (new, mut new_reply) = permissions.queue_question(tool(), 1, String::new(), later);

        assert!(permissions.expire(start + QUESTION_EXPIRY));
        assert_eq!(old_reply.try_recv().unwrap(), Reply::Refused);
        assert!(new_reply.try_recv().is_err());
        let waiting = permissions.pending_at(start + QUESTION_EXPIRY);
        assert_eq!(waiting.len(), 1);
        assert_eq!(waiting[0].shown.id, new);
        assert_ne!(old, new);
    }

    #[test]
    fn asks_nothing_for_a_program_that_ended() {
        let permissions = Permissions::default();
        permissions.queue.lock().ended.insert(7);
        let (_, mut reply) = permissions.queue_question(tool(), 7, String::new(), Instant::now());
        assert_eq!(reply.try_recv().unwrap(), Reply::Cancelled);
        assert!(permissions.pending_at(Instant::now()).is_empty());
    }

    #[test]
    fn a_cancelled_question_takes_no_answer() {
        let permissions = Permissions::default();
        let now = Instant::now();
        let (id, mut reply) = permissions.queue_question(tool(), 3, "turn".to_owned(), now);
        let token = token_of(&permissions, id, now);
        assert!(permissions.settle_matching(Reply::Cancelled, |pending| pending.process == 3));
        assert_eq!(reply.try_recv().unwrap(), Reply::Cancelled);
        assert_eq!(
            permissions
                .answer_with(id, &token, Some("allow-once".to_owned()), now)
                .unwrap_err(),
            NotTaken::Gone
        );
    }

    #[test]
    fn shows_the_editor_each_question_with_its_token() {
        let permissions = Permissions::default();
        let now = Instant::now();
        let (id, _reply) = permissions.queue_question(file(), 1, String::new(), now);
        let shown = serde_json::to_value(permissions.pending_at(now)).unwrap();
        assert_eq!(shown[0]["id"], id);
        assert_eq!(shown[0]["kind"], "file");
        assert_eq!(shown[0]["path"], "/Users/me/a.fig");
        assert_eq!(shown[0]["token"].as_str().unwrap().len(), 32);
        assert_eq!(
            shown[0]["expiresInMs"],
            u64::try_from(QUESTION_EXPIRY.as_millis()).unwrap()
        );
    }

    #[test]
    fn logs_the_answer_without_the_tools_input() {
        let answered = Answered {
            id: 4,
            question: tool(),
            reply: Reply::Chose("allow-once".to_owned()),
        };
        let at = SystemTime::UNIX_EPOCH + Duration::from_millis(1234);
        let line: Value = serde_json::from_str(&answer_line(&answered, at)).unwrap();
        assert_eq!(line["at"], 1234);
        assert_eq!(line["id"], 4);
        assert_eq!(line["answer"], "allow-once");
        assert_eq!(line["question"]["kind"], "tool");
        assert_eq!(line["question"]["title"], "Run ls");
        assert!(line["question"].get("params").is_none());
        let refused = Answered {
            id: 5,
            question: file(),
            reply: Reply::Refused,
        };
        let line: Value = serde_json::from_str(&answer_line(&refused, at)).unwrap();
        assert_eq!(line["answer"], "refused");
        assert_eq!(line["question"]["path"], "/Users/me/a.fig");
    }
}
