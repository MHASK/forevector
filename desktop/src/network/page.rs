//! Renders a web page in a hidden webview, so the scripts that build it run, then reads back the
//! document they built. The webview is incognito and has no capability; Tauri lets a remote origin
//! call no command without one, so the page reaches nothing of the app's. Pop-ups, downloads, and
//! navigation away from the web are refused.
//!
//! Forevector: a render reaches public addresses only. Its page must be one, and every navigation
//! after it, redirects and frames included, is held to the same rule; on macOS 14 and later every
//! connection the page makes goes through `render_proxy`, which connects only to public addresses
//! whatever a name resolves to. This computer's own addresses are reached only when the person
//! typed one, as a development server's; the local network never. What the page reads back is
//! capped at `ANSWER_LIMIT`, and what it loads at `render_proxy::RENDER_BYTE_LIMIT`.

use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::{Duration, Instant};

use serde_with::SerializeDisplay;
use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::{AppHandle, Runtime, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tokio::sync::oneshot;

use super::address::literal_ip;
use super::render_proxy::{self, is_loopback, RenderPolicy};

/// The longest a page may take to load and settle before it is read as it stands.
const RENDER_LIMIT: Duration = Duration::from_secs(30);
/// How often a loaded page is asked whether it has settled.
const POLL_INTERVAL: Duration = Duration::from_millis(200);
/// How long a loaded page must go without a change to its document or a finished request to count
/// as built: long enough for a page to fetch its data and render it after it loads.
const QUIET_PERIOD: Duration = Duration::from_millis(1000);
/// How long one script may take to answer before the page counts as unresponsive.
const SCRIPT_LIMIT: Duration = Duration::from_secs(10);
/// Forevector: the most a script's answer may hold; a page whose snapshot is larger is refused,
/// as the import could not lay it out.
const ANSWER_LIMIT: usize = 32 * 1024 * 1024;
/// Forevector: names only a local network answers to, as `import-url/address.ts` lists them.
const LOCAL_SUFFIXES: [&str; 7] = [
    ".local",
    ".internal",
    ".intranet",
    ".lan",
    ".home",
    ".home.arpa",
    ".corp",
];
/// Forevector: run in every frame of a rendered page before its own scripts. Peer connections go
/// around the proxy, so the page gets none.
const RENDER_INIT_SCRIPT: &str = r#"(() => {
  for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCIceCandidate', 'RTCSessionDescription', 'WebTransport']) {
    try { Object.defineProperty(window, name, { value: undefined, configurable: false, writable: false }) } catch {}
  }
})()"#;

/// Why a page could not be rendered, as the editor shows it.
#[derive(Debug, thiserror::Error, SerializeDisplay)]
pub enum RenderError {
    #[error("Not a web address: {0}")]
    NotAnAddress(#[from] url::ParseError),
    #[error("Only web pages can be rendered")]
    NotWeb,
    #[error("Only public web pages can be rendered: addresses on this computer or its network are refused")]
    NotPublic,
    #[error("The page is too large to import")]
    TooLarge,
    #[error("The render was cancelled")]
    Cancelled,
    #[error("Could not open the page: {0}")]
    Opening(tauri::Error),
    #[error("Could not open the page")]
    NoWindow,
    #[error(transparent)]
    Script(#[from] tauri::Error),
    #[error("The page stopped answering")]
    Unanswered,
    #[error("The page closed")]
    Closed,
    #[error("The page answered unreadably: {0}")]
    Unreadable(#[from] serde_json::Error),
}

static NEXT_RENDER: AtomicU64 = AtomicU64::new(0);

/// The renders under way by the id the app gave each, and how to cancel each one.
static RENDERS: LazyLock<Mutex<HashMap<String, oneshot::Sender<()>>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RenderRequest {
    /// Names the render, so `cancel_web_page_render` can stop it.
    id: String,
    url: String,
    width: f64,
    height: f64,
    /// Answers `{ ready, changes }`: whether the page has loaded with its fonts, and how much
    /// activity it has had, changes to its document and finished requests.
    settle_script: String,
    /// Answers the snapshot the app imports.
    snapshot_script: String,
    /// Forevector: the person typed this address on this computer, as a development server's,
    /// so the page may reach this computer too, though never the local network. An agent's page,
    /// and any other, never does.
    #[serde(default)]
    typed_local: bool,
}

#[derive(Debug, serde::Deserialize)]
struct Settling {
    ready: bool,
    changes: u64,
    /// Tells one document from the next, as a page that navigates becomes another.
    document: f64,
}

fn is_web(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https")
}

/// Forevector: whether `url` names this computer by what it says: `localhost`, a name under it, or
/// a loopback address.
fn is_loopback_address(url: &Url) -> bool {
    match url.host() {
        Some(url::Host::Domain(host)) => {
            let host = host.trim_end_matches('.').to_ascii_lowercase();
            host == "localhost" || host.ends_with(".localhost")
        }
        Some(_) => literal_ip(url).is_some_and(is_loopback),
        None => false,
    }
}

/// Forevector: whether `url`'s name is one only a local network answers to: a single word, as
/// `printer`, or a local suffix, as `nas.local`.
fn is_local_name(url: &Url) -> bool {
    let Some(url::Host::Domain(host)) = url.host() else {
        return false;
    };
    let host = host.trim_end_matches('.').to_ascii_lowercase();
    !host.contains('.') || LOCAL_SUFFIXES.iter().any(|suffix| host.ends_with(suffix))
}

/// Forevector: whether a render under `policy` may go to `url` by what it says: a web page on a
/// public address, or this computer when the person typed an address on it. A name is resolved
/// by the proxy, or, where there is none, by `resolves_publicly`.
fn navigable(url: &Url, policy: RenderPolicy) -> bool {
    if !is_web(url) {
        return false;
    }
    if is_loopback_address(url) {
        return policy.allow_loopback;
    }
    if is_local_name(url) {
        return false;
    }
    literal_ip(url).is_none_or(|ip| policy.allows(ip))
}

/// Forevector: whether every address `url`'s name resolves to may be reached under `policy`;
/// a literal address answers for itself. Blocking: for the navigation check where the proxy
/// cannot hold the page to public addresses (before macOS 14).
fn resolves_publicly(url: &Url, policy: RenderPolicy) -> bool {
    use std::net::ToSocketAddrs;
    let (Some(host), Some(port)) = (url.host_str(), url.port_or_known_default()) else {
        return false;
    };
    if literal_ip(url).is_some() {
        return true;
    }
    match (host.trim_matches(['[', ']']), port).to_socket_addrs() {
        Ok(addresses) => {
            let ips: Vec<IpAddr> = addresses.map(|address| address.ip()).collect();
            !ips.is_empty() && ips.into_iter().all(|ip| policy.allows(ip))
        }
        Err(_) => false,
    }
}

/// The address a render opens: a web page's, never a file or another app's scheme. Forevector:
/// and a public one, or this computer when the person typed it (`RenderRequest::typed_local`),
/// with what the render may reach after it.
fn web_address(url: &str, typed_local: bool) -> Result<(Url, RenderPolicy), RenderError> {
    let url = Url::parse(url)?;
    if !is_web(&url) {
        return Err(RenderError::NotWeb);
    }
    let policy = RenderPolicy {
        allow_loopback: typed_local && is_loopback_address(&url),
    };
    if navigable(&url, policy) {
        Ok((url, policy))
    } else {
        Err(RenderError::NotPublic)
    }
}

/// Forevector: refuses a page whose name resolves to no address the render may reach, before it
/// is opened, so the person hears why rather than seeing an empty page.
async fn resolve_page(url: &Url, policy: RenderPolicy) -> Result<(), RenderError> {
    if literal_ip(url).is_some() {
        return Ok(());
    }
    let (Some(host), Some(port)) = (url.host_str(), url.port_or_known_default()) else {
        return Err(RenderError::NotWeb);
    };
    let Ok(addresses) = tokio::net::lookup_host((host, port)).await else {
        // A name that does not resolve fails to load as it would in a browser.
        return Ok(());
    };
    let ips: Vec<IpAddr> = addresses.map(|address| address.ip()).collect();
    if ips.iter().any(|ip| policy.allows(*ip)) {
        Ok(())
    } else {
        Err(RenderError::NotPublic)
    }
}

/// Forevector: whether this system routes a webview's connections through a proxy it is given:
/// WebKit's proxy settings arrived in macOS 14, and naming one before that stops the app.
fn proxies_renders() -> bool {
    #[cfg(target_os = "macos")]
    {
        matches!(
            tauri_plugin_os::version(),
            tauri_plugin_os::Version::Semantic(major, _, _) if major >= 14
        )
    }
    #[cfg(not(target_os = "macos"))]
    {
        false
    }
}

/// Runs `script` in the page and parses what it returns, or fails when it does not answer within
/// `limit`.
async fn evaluate<R: Runtime>(
    window: &WebviewWindow<R>,
    script: &str,
    limit: Duration,
) -> Result<serde_json::Value, RenderError> {
    let (sender, receiver) = oneshot::channel::<String>();
    let sender = Mutex::new(Some(sender));
    window.eval_with_callback(script, move |result| {
        if let Some(sender) = sender.lock().ok().and_then(|mut slot| slot.take()) {
            let _ = sender.send(result);
        }
    })?;
    let answer = tokio::time::timeout(limit, receiver)
        .await
        .map_err(|_| RenderError::Unanswered)?
        .map_err(|_| RenderError::Closed)?;
    if answer.len() > ANSWER_LIMIT {
        return Err(RenderError::TooLarge);
    }
    Ok(serde_json::from_str(&answer)?)
}

/// Waits until the page has loaded, its fonts with it, and has gone `QUIET_PERIOD` without a change
/// to its document or a finished request, as a page that builds itself has finished, or until
/// `deadline`, when it is read as it stands. A page that navigates starts its quiet period again.
async fn settle<R: Runtime>(window: &WebviewWindow<R>, script: &str, deadline: Instant) {
    let mut last: Option<(f64, u64, Instant)> = None;
    loop {
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            return;
        }
        let Ok(answer) = evaluate(window, script, remaining.min(SCRIPT_LIMIT)).await else {
            return;
        };
        let Ok(settling) = serde_json::from_value::<Settling>(answer) else {
            return;
        };
        let now = Instant::now();
        match last {
            Some((document, changes, since))
                if document == settling.document && changes == settling.changes =>
            {
                if settling.ready && now.duration_since(since) >= QUIET_PERIOD {
                    return;
                }
            }
            _ => last = Some((settling.document, settling.changes, now)),
        }
        tokio::time::sleep(POLL_INTERVAL.min(remaining)).await;
    }
}

async fn render<R: Runtime>(
    window: &WebviewWindow<R>,
    loaded: oneshot::Receiver<()>,
    request: &RenderRequest,
) -> Result<serde_json::Value, RenderError> {
    let deadline = Instant::now() + RENDER_LIMIT;
    // A page that never finishes loading is still read once the limit passes.
    let _ = tokio::time::timeout(RENDER_LIMIT, loaded).await;
    settle(window, &request.settle_script, deadline).await;
    evaluate(window, &request.snapshot_script, SCRIPT_LIMIT).await
}

/// Forevector: the page a snapshot says it ended at, which must still be one the render may
/// reach: its scripts may have moved it.
fn check_ended_at(snapshot: &serde_json::Value, policy: RenderPolicy) -> Result<(), RenderError> {
    let ended = snapshot
        .get("url")
        .and_then(serde_json::Value::as_str)
        .ok_or(RenderError::NotWeb)?;
    if navigable(&Url::parse(ended)?, policy) {
        Ok(())
    } else {
        Err(RenderError::NotPublic)
    }
}

/// The hidden webview pages are rendered in, kept for the app's lifetime and reused: a webview
/// closed on macOS leaves its window behind, so one made per render would leave one per render.
/// `loaded` is where the page now loading reports that it has.
struct RenderWindow {
    window: WebviewWindow,
    loaded: Arc<Mutex<Option<oneshot::Sender<()>>>>,
    /// Forevector: whether the render under way may reach this computer, read by the navigation
    /// check, which is made once for every render.
    allow_loopback: Arc<AtomicBool>,
}

/// The render window, once a render has made it; held for the whole of a render, so renders take
/// turns in it.
static RENDER_WINDOW: LazyLock<tokio::sync::Mutex<Option<RenderWindow>>> =
    LazyLock::new(|| tokio::sync::Mutex::new(None));

/// Where the render window goes between renders, so no page runs in it meanwhile.
const BLANK_PAGE: &str = "about:blank";

fn is_blank(url: &Url) -> bool {
    url.scheme() == "about"
}

fn build_render_window(app: &AppHandle) -> tauri::Result<RenderWindow> {
    let loaded = Arc::new(Mutex::new(None::<oneshot::Sender<()>>));
    let reporting = Arc::clone(&loaded);
    let allow_loopback = Arc::new(AtomicBool::new(false));
    let navigating = Arc::clone(&allow_loopback);
    // Forevector: every connection through the proxy where the system takes one; elsewhere each
    // navigation's name is resolved and checked before it goes.
    let proxy = if proxies_renders() {
        render_proxy::proxy_url()
    } else {
        None
    };
    let proxied = proxy.is_some();
    let label = format!("web-page-{}", NEXT_RENDER.fetch_add(1, Ordering::Relaxed));
    let blank = Url::parse(BLANK_PAGE).map_err(tauri::Error::InvalidUrl)?;
    let mut builder = WebviewWindowBuilder::new(app, &label, WebviewUrl::External(blank))
        .visible(false)
        .focused(false)
        .skip_taskbar(true)
        .incognito(true)
        .initialization_script_for_all_frames(RENDER_INIT_SCRIPT)
        // Web pages on addresses the render may reach, and the blank page between them.
        .on_navigation(move |url| {
            let policy = RenderPolicy {
                allow_loopback: navigating.load(Ordering::Relaxed),
            };
            is_blank(url) || (navigable(url, policy) && (proxied || resolves_publicly(url, policy)))
        })
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_download(|_, _| false)
        .on_page_load(move |_, payload| {
            // Only the page being rendered counts, not the blank page left for it.
            if payload.event() == PageLoadEvent::Finished && !is_blank(payload.url()) {
                if let Some(sender) = reporting.lock().ok().and_then(|mut slot| slot.take()) {
                    let _ = sender.send(());
                }
            }
        });
    if let Some(proxy) = proxy {
        builder = builder.proxy_url(proxy);
    }
    let window = builder.build()?;
    Ok(RenderWindow {
        window,
        loaded,
        allow_loopback,
    })
}

/// Opens `request.url` in the hidden render webview at the given size, waits for the page to build
/// itself, and returns what `request.snapshot_script` reads from it. The webview is left on a blank
/// page afterwards, with nothing of the page kept.
#[tauri::command]
pub async fn render_web_page(
    app: AppHandle,
    request: RenderRequest,
) -> Result<serde_json::Value, RenderError> {
    let (url, policy) = web_address(&request.url, request.typed_local)?;
    resolve_page(&url, policy).await?;
    // Registered before the render waits its turn, so a cancel that arrives meanwhile is not lost.
    let (cancel_sender, cancelled) = oneshot::channel::<()>();
    if let Ok(mut renders) = RENDERS.lock() {
        renders.insert(request.id.clone(), cancel_sender);
    }
    let result = tokio::select! {
        result = render_in_window(&app, url, policy, &request) => result,
        _ = cancelled => Err(RenderError::Cancelled),
    };
    forget_render(&request.id);
    // A render cancelled while its page ran leaves the page; the next one, or this, blanks it.
    if let Ok(mut slot) = RENDER_WINDOW.try_lock() {
        if slot
            .as_ref()
            .is_some_and(|render_window| blank(&render_window.window).is_err())
        {
            discard(&mut slot);
        }
    }
    result
}

/// Leaves the render window on the blank page, with the page's data cleared.
fn blank(window: &WebviewWindow) -> tauri::Result<()> {
    let blank = Url::parse(BLANK_PAGE).map_err(tauri::Error::InvalidUrl)?;
    window.navigate(blank)?;
    window.clear_all_browsing_data()
}

async fn render_in_window(
    app: &AppHandle,
    url: Url,
    policy: RenderPolicy,
    request: &RenderRequest,
) -> Result<serde_json::Value, RenderError> {
    let mut slot = RENDER_WINDOW.lock().await;
    if slot.is_none() {
        *slot = Some(build_render_window(app).map_err(RenderError::Opening)?);
    }
    let Some(render_window) = slot.as_ref() else {
        return Err(RenderError::NoWindow);
    };
    // Forevector: the proxy serves this render alone, and stops when it ends or is cancelled.
    let _ticket = render_proxy::begin(policy);
    render_window
        .allow_loopback
        .store(policy.allow_loopback, Ordering::Relaxed);
    let (loaded_sender, loaded) = oneshot::channel::<()>();
    let opened = (|| {
        render_window.window.clear_all_browsing_data()?;
        render_window
            .window
            .set_size(tauri::LogicalSize::new(request.width, request.height))?;
        if let Ok(mut waiting) = render_window.loaded.lock() {
            *waiting = Some(loaded_sender);
        }
        render_window.window.navigate(url)
    })();
    if let Err(error) = opened {
        // A window that no longer answers is made again for the next render.
        discard(&mut slot);
        return Err(RenderError::Opening(error));
    }
    let result = render(&render_window.window, loaded, request)
        .await
        .and_then(|snapshot| check_ended_at(&snapshot, policy).map(|()| snapshot));
    render_window.allow_loopback.store(false, Ordering::Relaxed);
    if blank(&render_window.window).is_err() {
        discard(&mut slot);
    }
    result
}

/// Closes the render window and forgets it, so the next render makes a new one: a window that did
/// not go back to the blank page may still be running the page it had.
fn discard(slot: &mut Option<RenderWindow>) {
    if let Some(render_window) = slot.take() {
        let _ = render_window.window.destroy();
    }
}

/// Drops the cancel channel of the render `id` names, once it has ended or could not start.
fn forget_render(id: &str) {
    if let Ok(mut renders) = RENDERS.lock() {
        renders.remove(id);
    }
}

/// Stops the render `id` names, if it is still under way: its page closes at once, and the render
/// fails.
#[tauri::command]
pub fn cancel_web_page_render(id: String) {
    let sender = RENDERS
        .lock()
        .ok()
        .and_then(|mut renders| renders.remove(&id));
    if let Some(sender) = sender {
        let _ = sender.send(());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_only_web_addresses() {
        assert_eq!(
            web_address("https://example.com/", false)
                .unwrap()
                .0
                .as_str(),
            "https://example.com/"
        );
        for other in [
            "file:///etc/passwd",
            "tauri://localhost/",
            "javascript:alert(1)",
        ] {
            assert!(matches!(web_address(other, true), Err(RenderError::NotWeb)));
        }
        assert!(matches!(
            web_address("not an address", false),
            Err(RenderError::NotAnAddress(_))
        ));
    }

    #[test]
    fn renders_public_pages_and_this_computer_only_as_typed() {
        // This computer, only when the person typed it, and then it may reach this computer.
        let (url, policy) = web_address("http://localhost:3000/app", true).unwrap();
        assert_eq!(url.as_str(), "http://localhost:3000/app");
        assert!(policy.allow_loopback);
        for page in [
            "http://localhost:3000/app",
            "http://127.0.0.1:8080/",
            "http://[::1]/",
            "http://app.localhost/",
        ] {
            assert!(
                matches!(web_address(page, false), Err(RenderError::NotPublic)),
                "{page}"
            );
        }
        // A public page never may, even when typed.
        assert!(
            !web_address("https://example.com/", true)
                .unwrap()
                .1
                .allow_loopback
        );
        // The local network never, typed or not.
        for page in [
            "http://192.168.1.1/",
            "http://10.0.0.8/admin",
            "http://169.254.169.254/latest/meta-data/",
            "http://[fe80::1]/",
            "http://printer/",
            "http://nas.local/",
            "http://router.home.arpa/",
        ] {
            for typed in [false, true] {
                assert!(
                    matches!(web_address(page, typed), Err(RenderError::NotPublic)),
                    "{page} typed={typed}"
                );
            }
        }
        // A loopback address in another spelling is still this computer.
        for page in ["http://0x7f.1/", "http://2130706433/"] {
            assert!(matches!(
                web_address(page, false),
                Err(RenderError::NotPublic)
            ));
            assert!(web_address(page, true).unwrap().1.allow_loopback);
        }
    }

    #[test]
    fn navigation_after_the_page_is_held_to_its_policy() {
        let strict = RenderPolicy::default();
        let typed = RenderPolicy {
            allow_loopback: true,
        };
        let url = |text: &str| Url::parse(text).unwrap();
        assert!(navigable(&url("https://example.com/next"), strict));
        assert!(!navigable(&url("http://localhost:5173/"), strict));
        assert!(navigable(&url("http://localhost:5173/"), typed));
        assert!(!navigable(&url("http://192.168.0.10/"), typed));
        assert!(!navigable(&url("file:///etc/hosts"), typed));
        assert!(check_ended_at(
            &serde_json::json!({ "url": "https://example.com/" }),
            strict
        )
        .is_ok());
        assert!(matches!(
            check_ended_at(&serde_json::json!({ "url": "http://10.1.1.1/" }), strict),
            Err(RenderError::NotPublic)
        ));
    }
}
