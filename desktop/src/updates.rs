//! Update checks on the channel the editor asks for: stable releases or nightly builds.
//!
//! The updater plugin's own `check` reads only the feed in `tauri.conf.json` and offers only newer
//! versions. This picks the channel's feed, and on the other channel than the running build's it
//! offers that channel's newest build even when it is older, so switching from nightly back to
//! stable takes effect at the next check. The update goes into the webview's resources as the
//! plugin's own check puts it, so the plugin's download and install commands take it from there.

use semver::Version;
use serde::{Deserialize, Serialize};
use serde_with::SerializeDisplay;
use tauri::{Manager, ResourceId, Runtime, State, Webview};
use tauri_plugin_updater::UpdaterExt;
use url::Url;

use crate::capabilities::DesktopCapabilities;

// Forevector: no feed is built in. A release names its own feeds and the key that signs them in
// its build environment, and a build without both never updates itself, so it asks no one's
// server, least of all upstream's.
/// The stable channel's feed, from `FOREVECTOR_UPDATER_FEED` at build time.
const STABLE_FEED: Option<&str> = option_env!("FOREVECTOR_UPDATER_FEED");
/// The nightly channel's feed, from `FOREVECTOR_UPDATER_NIGHTLY_FEED`; a release may have none.
const NIGHTLY_FEED: Option<&str> = option_env!("FOREVECTOR_UPDATER_NIGHTLY_FEED");
/// The minisign public key, as Tauri writes it, from `FOREVECTOR_UPDATER_PUBKEY`.
const PUBLIC_KEY: Option<&str> = option_env!("FOREVECTOR_UPDATER_PUBKEY");
/// The pre-release label of nightly builds, which are versioned `X.Y.Z-nightly.YYYYMMDD`.
const NIGHTLY_LABEL: &str = "nightly";

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum UpdateChannel {
    Stable,
    Nightly,
}

impl UpdateChannel {
    /// The channel a build belongs to, read from its version.
    pub fn of(version: &Version) -> Self {
        if version.pre.as_str().split('.').next() == Some(NIGHTLY_LABEL) {
            Self::Nightly
        } else {
            Self::Stable
        }
    }

    fn feed(self, feeds: &UpdateFeeds) -> Option<&'static str> {
        match self {
            Self::Stable => Some(feeds.stable),
            Self::Nightly => feeds.nightly,
        }
    }
}

/// Forevector: where this build updates from and the key its updates are signed with.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct UpdateFeeds {
    pub stable: &'static str,
    pub nightly: Option<&'static str>,
    pub public_key: &'static str,
}

/// A value the build environment set, other than blank.
fn set(value: Option<&'static str>) -> Option<&'static str> {
    value.map(str::trim).filter(|value| !value.is_empty())
}

/// The feeds a build has: none unless both the stable feed and the key are set.
fn feeds_from(
    stable: Option<&'static str>,
    nightly: Option<&'static str>,
    public_key: Option<&'static str>,
) -> Option<UpdateFeeds> {
    Some(UpdateFeeds {
        stable: set(stable)?,
        nightly: set(nightly),
        public_key: set(public_key)?,
    })
}

/// This build's feeds; `None` turns self-updates off (`DesktopCapabilities::from_env`).
pub fn build_feeds() -> Option<UpdateFeeds> {
    feeds_from(STABLE_FEED, NIGHTLY_FEED, PUBLIC_KEY)
}

/// Whether a build at `current` following `channel` is offered `remote`: a newer version on its
/// own channel, or any other version on the other one, which moves it to that channel.
pub fn offers(channel: UpdateChannel, current: &Version, remote: &Version) -> bool {
    if UpdateChannel::of(current) == channel {
        remote > current
    } else {
        remote != current
    }
}

/// What the plugin's JavaScript `Update` is built from, as the plugin's own check returns it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateMetadata {
    rid: ResourceId,
    current_version: String,
    version: String,
    date: Option<String>,
    body: Option<String>,
    raw_json: serde_json::Value,
}

#[derive(Debug, thiserror::Error, SerializeDisplay)]
pub enum UpdateError {
    #[error("This build does not update itself")]
    NotSelfUpdating,
    #[error("This build has no update feed for that channel")]
    NoFeed,
    #[error(transparent)]
    Feed(#[from] url::ParseError),
    #[error(transparent)]
    Updater(#[from] tauri_plugin_updater::Error),
}

#[tauri::command]
pub async fn check_for_update<R: Runtime>(
    webview: Webview<R>,
    capabilities: State<'_, DesktopCapabilities>,
    channel: UpdateChannel,
) -> Result<Option<UpdateMetadata>, UpdateError> {
    // Without self-updates the updater plugin is not registered, and asking it would panic.
    if !capabilities.self_update {
        return Err(UpdateError::NotSelfUpdating);
    }
    let feeds = build_feeds().ok_or(UpdateError::NotSelfUpdating)?;
    let feed = Url::parse(channel.feed(&feeds).ok_or(UpdateError::NoFeed)?)?;
    let updater = webview
        .updater_builder()
        .endpoints(vec![feed])?
        .version_comparator(move |current, release| offers(channel, &current, &release.version))
        .build()?;
    let Some(update) = updater.check().await? else {
        return Ok(None);
    };
    // The feed's own date, as the plugin's check reports it, without parsing it again.
    let date = update
        .raw_json
        .get("pub_date")
        .and_then(serde_json::Value::as_str)
        .map(str::to_owned);
    Ok(Some(UpdateMetadata {
        current_version: update.current_version.clone(),
        version: update.version.clone(),
        date,
        body: update.body.clone(),
        raw_json: update.raw_json.clone(),
        rid: webview.resources_table().add(update),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn version(text: &str) -> Version {
        Version::parse(text).expect("a test version")
    }

    const FEED: &str = "https://updates.example.com/stable/latest.json";
    const NIGHTLY: &str = "https://updates.example.com/nightly/latest.json";
    const KEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IGV4YW1wbGU=";

    #[test]
    fn a_build_without_a_feed_or_a_key_does_not_update_itself() {
        assert_eq!(feeds_from(None, None, None), None);
        assert_eq!(feeds_from(Some(FEED), Some(NIGHTLY), None), None);
        assert_eq!(feeds_from(None, Some(NIGHTLY), Some(KEY)), None);
        assert_eq!(feeds_from(Some(" "), None, Some(KEY)), None);
        assert_eq!(feeds_from(Some(FEED), None, Some("")), None);
    }

    #[test]
    fn a_build_with_a_feed_and_a_key_updates_from_them_alone() {
        let feeds = feeds_from(Some(FEED), None, Some(KEY)).expect("configured");
        assert_eq!(
            feeds,
            UpdateFeeds {
                stable: FEED,
                nightly: None,
                public_key: KEY
            }
        );
        assert_eq!(UpdateChannel::Stable.feed(&feeds), Some(FEED));
        // No nightly feed: the nightly channel has nothing to ask, rather than another feed.
        assert_eq!(UpdateChannel::Nightly.feed(&feeds), None);
        let both = feeds_from(Some(FEED), Some(NIGHTLY), Some(KEY)).expect("configured");
        assert_eq!(UpdateChannel::Nightly.feed(&both), Some(NIGHTLY));
        assert_eq!(set(Some("  x  ")), Some("x"));
    }

    #[test]
    fn reads_the_channel_from_the_version() {
        assert_eq!(UpdateChannel::of(&version("0.17.0")), UpdateChannel::Stable);
        assert_eq!(
            UpdateChannel::of(&version("0.17.0-beta.5")),
            UpdateChannel::Stable
        );
        assert_eq!(
            UpdateChannel::of(&version("0.17.0-nightly.20261116")),
            UpdateChannel::Nightly
        );
        assert_eq!(
            UpdateChannel::of(&version("0.17.0-nightly.20261116.2")),
            UpdateChannel::Nightly
        );
    }

    #[test]
    fn offers_only_newer_versions_on_the_build_own_channel() {
        let nightly = UpdateChannel::Nightly;
        let stable = UpdateChannel::Stable;
        assert!(offers(stable, &version("0.16.2"), &version("0.17.0")));
        assert!(!offers(stable, &version("0.17.0"), &version("0.17.0")));
        assert!(!offers(stable, &version("0.17.0"), &version("0.16.2")));
        assert!(offers(
            nightly,
            &version("0.17.0-nightly.20261116"),
            &version("0.17.0-nightly.20261117")
        ));
        assert!(!offers(
            nightly,
            &version("0.17.0-nightly.20261117"),
            &version("0.17.0-nightly.20261117")
        ));
    }

    #[test]
    fn moves_to_the_other_channel_even_to_an_older_version() {
        // A nightly switched to stable takes the current stable release at once.
        assert!(offers(
            UpdateChannel::Stable,
            &version("0.17.0-nightly.20261116"),
            &version("0.16.2")
        ));
        // A stable or beta build switched to nightly takes the newest nightly.
        assert!(offers(
            UpdateChannel::Nightly,
            &version("0.17.0-beta.5"),
            &version("0.17.0-nightly.20261116")
        ));
    }
}
