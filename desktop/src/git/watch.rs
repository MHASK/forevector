//! Watches a git folder for changes made outside the app: an agent editing its files, or a
//! `git pull`, `checkout` or `reset` in a terminal. Changes that come close together are read as
//! one; then the folder's files are hashed and compared with what the app last wrote or read, so
//! the app's own writes, whose hashes are known before they land, never count.

use std::path::PathBuf;
use std::sync::mpsc::{channel, RecvTimeoutError};
use std::sync::Arc;
use std::time::Duration;

use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use parking_lot::Mutex;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime};

use super::folder::FolderState;
use super::{GitError, GitFolders};

/// The event the editor reloads or offers a reload on, with the folder as it named it.
pub const FOLDER_CHANGED_EVENT: &str = "git://folder-changed";

/// How long changes must stop before the folder is compared: a pull writes many files.
const QUIET: Duration = Duration::from_millis(300);

#[derive(Clone, Serialize)]
struct FolderChanged {
    dir: String,
}

/// A folder being watched; dropping it stops the watcher, and its thread ends after.
pub struct Watching {
    _watcher: RecommendedWatcher,
}

/// Starts watching `dir`, its real path, telling the editor about it as `label`.
pub fn start<R: Runtime>(
    app: AppHandle<R>,
    dir: PathBuf,
    label: String,
) -> Result<Watching, GitError> {
    let state = app.state::<GitFolders>().folder(&dir);
    watch_folder(dir, state, move || {
        let _ = app.emit(FOLDER_CHANGED_EVENT, FolderChanged { dir: label.clone() });
    })
}

/// Watches `dir` and calls `changed` once changes from outside the app have settled.
pub fn watch_folder(
    dir: PathBuf,
    state: Arc<Mutex<FolderState>>,
    changed: impl Fn() + Send + 'static,
) -> Result<Watching, GitError> {
    let (signals, changes) = channel::<()>();
    let mut watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
        if event.is_ok() {
            let _ = signals.send(());
        }
    })
    .map_err(|error| GitError::Io(error.to_string()))?;
    watcher
        .watch(&dir, RecursiveMode::Recursive)
        .map_err(|error| GitError::Io(error.to_string()))?;
    std::thread::spawn(move || {
        while changes.recv().is_ok() {
            loop {
                match changes.recv_timeout(QUIET) {
                    Ok(()) => {}
                    Err(RecvTimeoutError::Timeout) => break,
                    // The watcher was dropped: nobody listens any more.
                    Err(RecvTimeoutError::Disconnected) => return,
                }
            }
            // Waits for a write in progress, whose hashes are then known.
            let outside = state.lock().changed_outside(&dir);
            match outside {
                Ok(true) => changed(),
                Ok(false) => {}
                Err(error) => eprintln!("[git] could not check {}: {error}", dir.display()),
            }
        }
    });
    Ok(Watching { _watcher: watcher })
}
