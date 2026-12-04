//! Forevector: the proxy every connection of the render webview goes through (`page.rs`), so a
//! page rendered with its scripts reaches public addresses only, whatever it asks for: the page
//! itself, its redirects, the files and data its scripts fetch, its sockets. A name is resolved
//! here and the connection made to the address it resolved to, so a name that answers with a
//! public address once and a private one later still reaches only a public one.
//!
//! It speaks SOCKS5 on this machine's loopback port, which WebKit's proxy settings name (macOS 14
//! and later). A connection is taken only while a render is under way, and every connection of a
//! render is cut when it ends, or once the render has moved more than `RENDER_BYTE_LIMIT`.

use std::io;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, LazyLock};
use std::time::Duration;

use parking_lot::Mutex;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::watch;

use super::address::is_public;

/// The most a render may move through the proxy, both ways together: a page past it is read as
/// it stands, with what it has loaded so far.
pub const RENDER_BYTE_LIMIT: u64 = 256 * 1024 * 1024;
/// How long the proxy waits for one address to answer before trying the next.
const CONNECT_LIMIT: Duration = Duration::from_secs(10);
/// How long a client may take to say where it wants to go.
const HANDSHAKE_LIMIT: Duration = Duration::from_secs(10);

const SOCKS_VERSION: u8 = 5;
const NO_AUTHENTICATION: u8 = 0;
const NO_ACCEPTABLE_METHOD: u8 = 0xff;
const COMMAND_CONNECT: u8 = 1;
const ADDRESS_V4: u8 = 1;
const ADDRESS_NAME: u8 = 3;
const ADDRESS_V6: u8 = 4;

/// The SOCKS5 replies the proxy gives.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
enum Reply {
    Succeeded = 0,
    GeneralFailure = 1,
    NotAllowed = 2,
    HostUnreachable = 4,
    CommandNotSupported = 7,
    AddressTypeNotSupported = 8,
}

/// What a render may reach: public addresses always, and this machine's own when the person
/// typed an address on it, as a development server's.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct RenderPolicy {
    pub allow_loopback: bool,
}

impl RenderPolicy {
    /// Whether a connection to `ip` is allowed.
    pub fn allows(self, ip: IpAddr) -> bool {
        is_public(ip) || (self.allow_loopback && is_loopback(ip))
    }
}

/// This machine's own addresses, IPv4-mapped ones included.
pub fn is_loopback(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => ip.is_loopback(),
        IpAddr::V6(ip) => {
            ip.is_loopback() || ip.to_ipv4_mapped().is_some_and(|v4| v4.is_loopback())
        }
    }
}

/// The render under way.
struct ActiveRender {
    policy: RenderPolicy,
    /// Bytes moved so far, both ways.
    moved: Arc<AtomicU64>,
}

struct ProxyState {
    active: Mutex<Option<ActiveRender>>,
    /// Counts renders begun and ended; every connection ends when it changes.
    era: watch::Sender<u64>,
}

static STATE: LazyLock<ProxyState> = LazyLock::new(|| ProxyState {
    active: Mutex::new(None),
    era: watch::channel(0).0,
});

/// The proxy's loopback address, once it listens; null when it could not.
static ADDRESS: LazyLock<Option<SocketAddr>> = LazyLock::new(|| match start() {
    Ok(address) => Some(address),
    Err(error) => {
        eprintln!("The render proxy could not start: {error}");
        None
    }
});

fn next_era() {
    STATE.era.send_modify(|era| *era = era.wrapping_add(1));
}

/// Starts listening on a loopback port of the system's choosing and serving connections.
fn start() -> io::Result<SocketAddr> {
    let listener = std::net::TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
    listener.set_nonblocking(true)?;
    let address = listener.local_addr()?;
    tauri::async_runtime::spawn(async move {
        let listener = match TcpListener::from_std(listener) {
            Ok(listener) => listener,
            Err(error) => {
                eprintln!("The render proxy could not listen: {error}");
                return;
            }
        };
        serve(listener).await;
    });
    Ok(address)
}

async fn serve(listener: TcpListener) {
    loop {
        let Ok((client, peer)) = listener.accept().await else {
            continue;
        };
        // Only this machine reaches a loopback port, but a stray peer is still turned away.
        if !peer.ip().is_loopback() {
            continue;
        }
        tauri::async_runtime::spawn(async move {
            let _ = handle(client).await;
        });
    }
}

/// The proxy's address as WebKit's settings take it, starting the proxy the first time.
pub fn proxy_url() -> Option<url::Url> {
    let address = (*ADDRESS)?;
    url::Url::parse(&format!("socks5://{address}")).ok()
}

/// A render under way, which the proxy serves until it is dropped.
pub struct RenderTicket(());

impl Drop for RenderTicket {
    fn drop(&mut self) {
        *STATE.active.lock() = None;
        next_era();
    }
}

/// Opens the proxy to one render with `policy`, cutting any connection left from the last one.
pub fn begin(policy: RenderPolicy) -> RenderTicket {
    *STATE.active.lock() = Some(ActiveRender {
        policy,
        moved: Arc::new(AtomicU64::new(0)),
    });
    next_era();
    RenderTicket(())
}

/// Where a client asked to go.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Destination {
    Address(IpAddr, u16),
    Name(String, u16),
}

async fn reply<W: AsyncWrite + Unpin>(client: &mut W, reply: Reply) -> io::Result<()> {
    // The bound address is not used by browsers; zeros say nothing about this machine.
    client
        .write_all(&[SOCKS_VERSION, reply as u8, 0, ADDRESS_V4, 0, 0, 0, 0, 0, 0])
        .await
}

/// Reads the client's greeting and request, answering the greeting; the request's destination,
/// or the reply it is refused with.
async fn read_request<S: AsyncRead + AsyncWrite + Unpin>(
    client: &mut S,
) -> io::Result<Result<Destination, Reply>> {
    let mut head = [0u8; 2];
    client.read_exact(&mut head).await?;
    if head[0] != SOCKS_VERSION {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "not SOCKS5"));
    }
    let mut methods = vec![0u8; usize::from(head[1])];
    client.read_exact(&mut methods).await?;
    if !methods.contains(&NO_AUTHENTICATION) {
        client
            .write_all(&[SOCKS_VERSION, NO_ACCEPTABLE_METHOD])
            .await?;
        return Err(io::Error::new(io::ErrorKind::InvalidData, "no method"));
    }
    client
        .write_all(&[SOCKS_VERSION, NO_AUTHENTICATION])
        .await?;

    let mut request = [0u8; 4];
    client.read_exact(&mut request).await?;
    let [version, command, _, kind] = request;
    if version != SOCKS_VERSION {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "not SOCKS5"));
    }
    let destination = match kind {
        ADDRESS_V4 => {
            let mut octets = [0u8; 4];
            client.read_exact(&mut octets).await?;
            IpAddr::V4(Ipv4Addr::from(octets))
        }
        ADDRESS_V6 => {
            let mut octets = [0u8; 16];
            client.read_exact(&mut octets).await?;
            IpAddr::V6(Ipv6Addr::from(octets))
        }
        ADDRESS_NAME => {
            let mut length = [0u8; 1];
            client.read_exact(&mut length).await?;
            let mut name = vec![0u8; usize::from(length[0])];
            client.read_exact(&mut name).await?;
            let port = client.read_u16().await?;
            let Ok(name) = String::from_utf8(name) else {
                return Ok(Err(Reply::HostUnreachable));
            };
            if command != COMMAND_CONNECT {
                return Ok(Err(Reply::CommandNotSupported));
            }
            return Ok(Ok(Destination::Name(name, port)));
        }
        _ => return Ok(Err(Reply::AddressTypeNotSupported)),
    };
    let port = client.read_u16().await?;
    if command != COMMAND_CONNECT {
        return Ok(Err(Reply::CommandNotSupported));
    }
    Ok(Ok(Destination::Address(destination, port)))
}

/// The addresses `destination` may be reached at under `policy`, in the order to try them.
async fn allowed_addresses(
    destination: &Destination,
    policy: RenderPolicy,
) -> Result<Vec<SocketAddr>, Reply> {
    let candidates: Vec<SocketAddr> = match destination {
        Destination::Address(ip, port) => vec![SocketAddr::new(*ip, *port)],
        Destination::Name(name, port) => tokio::net::lookup_host((name.as_str(), *port))
            .await
            .map_err(|_| Reply::HostUnreachable)?
            .collect(),
    };
    let allowed: Vec<SocketAddr> = candidates
        .into_iter()
        .filter(|address| policy.allows(address.ip()))
        .collect();
    if allowed.is_empty() {
        Err(Reply::NotAllowed)
    } else {
        Ok(allowed)
    }
}

async fn connect(addresses: &[SocketAddr]) -> Option<TcpStream> {
    for address in addresses {
        if let Ok(Ok(stream)) =
            tokio::time::timeout(CONNECT_LIMIT, TcpStream::connect(address)).await
        {
            return Some(stream);
        }
    }
    None
}

/// Copies `from` into `to`, counting what passes against the render's limit.
async fn copy_counted<R: AsyncRead + Unpin, W: AsyncWrite + Unpin>(
    from: &mut R,
    to: &mut W,
    moved: &AtomicU64,
) -> io::Result<()> {
    let mut buffer = vec![0u8; 16 * 1024];
    loop {
        let read = from.read(&mut buffer).await?;
        if read == 0 {
            return to.shutdown().await;
        }
        let total = moved.fetch_add(read as u64, Ordering::Relaxed) + read as u64;
        if total > RENDER_BYTE_LIMIT {
            return Err(io::Error::other("the render moved too much"));
        }
        to.write_all(&buffer[..read]).await?;
    }
}

async fn handle(mut client: TcpStream) -> io::Result<()> {
    let mut era = STATE.era.subscribe();
    let Some((policy, moved)) = STATE
        .active
        .lock()
        .as_ref()
        .map(|render| (render.policy, Arc::clone(&render.moved)))
    else {
        // No render is under way, so nothing may be reached.
        return Ok(());
    };
    era.mark_unchanged();
    let destination = match tokio::time::timeout(HANDSHAKE_LIMIT, read_request(&mut client)).await {
        Ok(Ok(Ok(destination))) => destination,
        Ok(Ok(Err(refusal))) => return reply(&mut client, refusal).await,
        Ok(Err(error)) => return Err(error),
        Err(_) => return Ok(()),
    };
    let addresses = match allowed_addresses(&destination, policy).await {
        Ok(addresses) => addresses,
        Err(refusal) => return reply(&mut client, refusal).await,
    };
    let Some(mut upstream) = connect(&addresses).await else {
        return reply(&mut client, Reply::HostUnreachable).await;
    };
    if era.has_changed().unwrap_or(true) {
        return reply(&mut client, Reply::GeneralFailure).await;
    }
    reply(&mut client, Reply::Succeeded).await?;
    let (mut client_read, mut client_write) = client.split();
    let (mut upstream_read, mut upstream_write) = upstream.split();
    tokio::select! {
        _ = copy_counted(&mut client_read, &mut upstream_write, &moved) => {}
        _ = copy_counted(&mut upstream_read, &mut client_write, &moved) => {}
        _ = era.changed() => {}
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_render_reaches_public_addresses_and_this_machine_only_when_typed() {
        let public: IpAddr = "93.184.216.34".parse().unwrap();
        let loopback: IpAddr = "127.0.0.1".parse().unwrap();
        let mapped: IpAddr = "::ffff:127.0.0.1".parse().unwrap();
        let private: IpAddr = "192.168.1.1".parse().unwrap();
        let link_local: IpAddr = "169.254.169.254".parse().unwrap();
        let strict = RenderPolicy::default();
        let typed = RenderPolicy {
            allow_loopback: true,
        };
        assert!(strict.allows(public));
        assert!(!strict.allows(loopback));
        assert!(!strict.allows(mapped));
        assert!(!strict.allows(private));
        assert!(!strict.allows(link_local));
        assert!(typed.allows(loopback));
        assert!(typed.allows(mapped));
        assert!(!typed.allows(private));
        assert!(!typed.allows(link_local));
    }

    async fn request(bytes: &[u8]) -> io::Result<Result<Destination, Reply>> {
        let (mut client, mut proxy) = tokio::io::duplex(1024);
        client.write_all(bytes).await?;
        read_request(&mut proxy).await
    }

    #[tokio::test]
    async fn requests_are_read_by_address_and_by_name() {
        let by_name = request(&[
            5, 1, 0, 5, 1, 0, 3, 11, b'e', b'x', b'a', b'm', b'p', b'l', b'e', b'.', b'c', b'o',
            b'm', 1, 187,
        ])
        .await
        .unwrap();
        assert_eq!(by_name, Ok(Destination::Name("example.com".into(), 443)));
        let by_address = request(&[5, 1, 0, 5, 1, 0, 1, 127, 0, 0, 1, 0, 80])
            .await
            .unwrap();
        assert_eq!(
            by_address,
            Ok(Destination::Address("127.0.0.1".parse().unwrap(), 80))
        );
        // BIND is not offered.
        let bind = request(&[5, 1, 0, 5, 2, 0, 1, 1, 1, 1, 1, 0, 80])
            .await
            .unwrap();
        assert_eq!(bind, Err(Reply::CommandNotSupported));
    }

    #[tokio::test]
    async fn private_destinations_are_refused_before_any_connection() {
        let strict = RenderPolicy::default();
        for destination in [
            Destination::Address("127.0.0.1".parse().unwrap(), 80),
            Destination::Address("10.0.0.1".parse().unwrap(), 80),
            Destination::Address("169.254.169.254".parse().unwrap(), 80),
            Destination::Address("::1".parse().unwrap(), 80),
            Destination::Name("localhost".into(), 80),
        ] {
            assert_eq!(
                allowed_addresses(&destination, strict).await,
                Err(Reply::NotAllowed),
                "{destination:?}"
            );
        }
        let typed = RenderPolicy {
            allow_loopback: true,
        };
        assert!(
            allowed_addresses(&Destination::Name("localhost".into(), 80), typed)
                .await
                .is_ok_and(|addresses| addresses.iter().all(|address| is_loopback(address.ip())))
        );
    }

    /// A SOCKS5 CONNECT to `target` through the running proxy: the reply code, and the stream.
    async fn connect_through(proxy: SocketAddr, target: SocketAddr) -> (u8, TcpStream) {
        let mut stream = TcpStream::connect(proxy).await.unwrap();
        stream.write_all(&[5, 1, 0]).await.unwrap();
        let mut method = [0u8; 2];
        stream.read_exact(&mut method).await.unwrap();
        assert_eq!(method, [5, 0]);
        let IpAddr::V4(ip) = target.ip() else {
            panic!("IPv4 only")
        };
        let mut request = vec![5, 1, 0, 1];
        request.extend_from_slice(&ip.octets());
        request.extend_from_slice(&target.port().to_be_bytes());
        stream.write_all(&request).await.unwrap();
        let mut answer = [0u8; 10];
        stream.read_exact(&mut answer).await.unwrap();
        (answer[1], stream)
    }

    #[tokio::test]
    async fn the_proxy_connects_only_where_the_render_may_go_and_only_while_it_runs() {
        let echo = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
        let target = echo.local_addr().unwrap();
        tokio::spawn(async move {
            while let Ok((mut socket, _)) = echo.accept().await {
                tokio::spawn(async move {
                    let mut buffer = [0u8; 64];
                    while let Ok(read) = socket.read(&mut buffer).await {
                        if read == 0 || socket.write_all(&buffer[..read]).await.is_err() {
                            break;
                        }
                    }
                });
            }
        });
        let proxy: SocketAddr = proxy_url()
            .and_then(|url| url.socket_addrs(|| None).ok())
            .and_then(|addresses| addresses.into_iter().next())
            .unwrap();

        // A page on the internet may not reach this computer.
        let strict = begin(RenderPolicy::default());
        let (code, _) = connect_through(proxy, target).await;
        assert_eq!(code, Reply::NotAllowed as u8);
        drop(strict);

        // A page the person typed on this computer may, until its render ends.
        let typed = begin(RenderPolicy {
            allow_loopback: true,
        });
        let (code, mut stream) = connect_through(proxy, target).await;
        assert_eq!(code, Reply::Succeeded as u8);
        stream.write_all(b"ping").await.unwrap();
        let mut echoed = [0u8; 4];
        stream.read_exact(&mut echoed).await.unwrap();
        assert_eq!(&echoed, b"ping");
        drop(typed);
        // The render ended, so its connection is cut.
        let mut rest = [0u8; 1];
        let cut = tokio::time::timeout(Duration::from_secs(2), stream.read(&mut rest)).await;
        assert!(matches!(cut, Ok(Ok(0)) | Ok(Err(_))), "{cut:?}");

        // With no render under way nothing is reached.
        let mut idle = TcpStream::connect(proxy).await.unwrap();
        let _ = idle.write_all(&[5, 1, 0]).await;
        let mut nothing = [0u8; 1];
        let closed = tokio::time::timeout(Duration::from_secs(2), idle.read(&mut nothing)).await;
        assert!(matches!(closed, Ok(Ok(0)) | Ok(Err(_))), "{closed:?}");
    }

    #[tokio::test]
    async fn a_render_past_its_limit_is_cut() {
        let moved = AtomicU64::new(RENDER_BYTE_LIMIT - 4);
        let (mut source, mut from) = tokio::io::duplex(64);
        let (mut to, _sink) = tokio::io::duplex(64);
        source.write_all(b"12345678").await.unwrap();
        drop(source);
        assert!(copy_counted(&mut from, &mut to, &moved).await.is_err());
    }
}
