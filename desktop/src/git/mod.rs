//! Forevector: a design file saved to a git folder, `<Name>.tomadora/`, written and committed
//! here with libgit2 (plan: `git-storage.md`, phase 1). The editor hands over the folder's files;
//! this module writes them, commits only that folder, and reads its history back.
//!
//! - Every command takes the folder's absolute path. The repository is found from it, the folder
//!   must lie inside its work tree and end in `.tomadora`, and the editor must have been given it
//!   (a folder picked in a dialog). Nothing is ever written inside `.git`, and links inside the
//!   folder are never followed (`paths`).
//! - A commit holds HEAD's tree with only the folder replaced, and updates only the folder's index
//!   entries, so whatever the person staged elsewhere stays staged (`repo::commit`). No hooks run:
//!   a repository's content must not run code in the app.
//! - Hidden names (`.DS_Store`, `.gitattributes`) inside the folder are the person's: the folder's
//!   writes leave them, its reads skip them, and its commits keep them as HEAD has them.
//! - A watcher tells the editor when the folder changes from outside, an agent editing its files
//!   or a `git pull`; the app's own writes never count, since each write records the files' hashes
//!   first (`watch`).
//!
//! Fetching and pushing are not here: they will go through the person's own git (phase 3).

mod folder;
mod paths;
mod repo;
mod watch;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_with::SerializeDisplay;
use tauri::{AppHandle, Manager, Runtime, Webview};
use tauri_plugin_fs::FsExt;

/// Why a git command failed, as the editor shows it.
#[derive(Debug, PartialEq, Eq, thiserror::Error, SerializeDisplay)]
pub enum GitError {
    #[error("Only the editor reaches git folders.")]
    NotEditor,
    #[error("Tomadora was not given this folder: {0}")]
    NotGranted(String),
    #[error("The path is not a Tomadora folder: its name must end in .tomadora.")]
    NotTomadoraFolder,
    #[error("The path must be a whole path, from the top of the disk.")]
    NotAbsolute,
    #[error("Tomadora never reads or writes inside a .git folder.")]
    InsideGitFolder,
    #[error("The folder is not in a git repository.")]
    NotInRepo,
    #[error("The folder is already in a git repository.")]
    AlreadyInRepo,
    #[error("The repository has no working folder.")]
    Bare,
    #[error("The folder is not inside the repository's working folder.")]
    OutsideRepo,
    #[error("\"{0}\" is a link, which Tomadora does not follow in a git folder.")]
    Link(String),
    #[error("\"{0}\" is not a file path inside the folder.")]
    BadPath(String),
    #[error("\"{0}\" is not an asset name: assets are named by their SHA-1 and an extension.")]
    BadAsset(String),
    #[error("\"{0}\" is listed twice, or as both a file and a folder.")]
    Duplicate(String),
    #[error("\"{0}\" needs either text or bytes.")]
    NoContent(String),
    #[error("\"{0}\" is not Base64.")]
    NotBase64(String),
    #[error("\"{path}\" is larger than {limit_mb} MB.")]
    TooLarge { path: String, limit_mb: u64 },
    #[error("The folder is larger than {0} MB.")]
    FolderTooLarge(u64),
    #[error("The repository is on a detached HEAD: check out a branch first.")]
    Detached,
    #[error("A {0} is in progress in the repository: finish it first.")]
    InProgress(String),
    #[error(
        "Set your name and email in git first: git config --global user.name \"Your Name\" and git config --global user.email you@example.com"
    )]
    NoIdentity,
    #[error("\"{0}\" is not a revision in this repository.")]
    Revision(String),
    #[error("The folder is not in the repository at {0}.")]
    NotAtRevision(String),
    #[error("\"{0}\" is not a branch Tomadora commits to: use refs/heads/tomadora/… or refs/heads/agents/….")]
    BadRef(String),
    #[error("\"{0}\" is the branch checked out now; Tomadora commits to it only from the folder.")]
    CheckedOutRef(String),
    #[error("Could not read or write the folder: {0}")]
    Io(String),
    /// Forevector: Home's Rename or Duplicate named a folder that is there already.
    #[error("\"{0}\" is taken: choose another name.")]
    Taken(String),
    /// Forevector: Home's Rename or Duplicate was given a name no folder can have.
    #[error("\"{0}\" cannot name a folder.")]
    BadName(String),
    #[error("Git could not do it: {0}")]
    Git(String),
}

impl From<std::io::Error> for GitError {
    fn from(error: std::io::Error) -> Self {
        Self::Io(error.to_string())
    }
}

impl From<git2::Error> for GitError {
    fn from(error: git2::Error) -> Self {
        Self::Git(error.message().to_owned())
    }
}

/// What the editor shows of a repository: where it is, its branch, and whether it can commit.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitRepoInfo {
    /// The working folder, as its real path.
    pub root: String,
    /// The working folder's name, which the file header shows.
    pub name: String,
    /// The branch HEAD names, also before its first commit; none on a detached HEAD.
    pub branch: Option<String>,
    /// The commit HEAD is at, in hex; none before the first commit.
    pub head: Option<String>,
    pub detached: bool,
    /// HEAD names a branch with no commit yet.
    pub unborn: bool,
    /// `clean`, or the operation in progress: `merge`, `revert`, `cherry-pick`, `bisect`,
    /// `rebase`, `apply-mailbox`.
    pub state: String,
    pub bare: bool,
    /// `.gitattributes` at the root sends files to Git LFS.
    pub uses_lfs: bool,
}

/// A name and email, as git's `user.name` and `user.email`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitSignature {
    pub name: String,
    pub email: String,
}

/// One file of the folder from the editor: text, or bytes as Base64.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitFileIn {
    /// Relative to the folder, with `/`.
    pub path: String,
    #[serde(default)]
    pub text: Option<String>,
    #[serde(default)]
    pub base64: Option<String>,
}

/// One file of the folder for the editor, its bytes as Base64.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitFileOut {
    pub path: String,
    pub base64: String,
}

/// What a write changed: files written, files removed, and how many were already so.
#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitWriteResult {
    pub written: Vec<String>,
    pub removed: Vec<String>,
    pub unchanged: u32,
}

/// Whether the folder differs from HEAD, and which of its files do.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitStatus {
    pub clean: bool,
    /// Relative to the folder.
    pub changed: Vec<String>,
}

/// The commit made, or none when the folder was already as HEAD has it.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitCommitResult {
    pub oid: Option<String>,
    pub summary: String,
    pub skipped: bool,
}

/// Forevector: where Home's Rename or Duplicate put a folder, and the commit that recorded it.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitPlaced {
    /// The new folder.
    pub dir: String,
    pub commit: GitCommitResult,
}

/// A commit that changed the folder.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitLogEntry {
    pub oid: String,
    pub summary: String,
    pub body: String,
    pub author: String,
    pub email: String,
    /// Seconds since 1970.
    pub time: i64,
}

/// What each folder's commands share: the hashes of its files as the app last wrote or read them,
/// and its watcher. One lock per folder, so a write and the watcher's check never interleave.
#[derive(Default)]
pub struct GitFolders {
    folders: Mutex<HashMap<PathBuf, Arc<Mutex<folder::FolderState>>>>,
}

impl GitFolders {
    fn folder(&self, dir: &Path) -> Arc<Mutex<folder::FolderState>> {
        self.folders
            .lock()
            .entry(dir.to_path_buf())
            .or_default()
            .clone()
    }
}

/// Refuses a webview other than the editor's, by its label (as `files::grants` does).
fn from_editor(label: &str) -> Result<(), GitError> {
    if label == "main" {
        Ok(())
    } else {
        Err(GitError::NotEditor)
    }
}

/// The editor was given `dir`: picked itself, or inside a folder picked with its subfolders. A
/// folder not made yet counts when its parent was given.
fn granted<R: Runtime>(app: &AppHandle<R>, dir: &Path) -> Result<(), GitError> {
    let scope = app.fs_scope();
    let parent_given = || !dir.exists() && dir.parent().is_some_and(|p| scope.is_allowed(p));
    if scope.is_allowed(dir) || parent_given() {
        Ok(())
    } else {
        Err(GitError::NotGranted(dir.display().to_string()))
    }
}

/// Runs `work` on a blocking thread: git and the disk take their time.
async fn blocking<T, F>(work: F) -> Result<T, GitError>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, GitError> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| GitError::Io(error.to_string()))?
}

fn check<R: Runtime>(app: &AppHandle<R>, webview: &Webview<R>, dir: &Path) -> Result<(), GitError> {
    from_editor(webview.label())?;
    paths::check_folder_name(dir)?;
    granted(app, dir)
}

/// The repository the folder is in, or null when it is in none.
#[tauri::command]
pub async fn git_open<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    dir: PathBuf,
) -> Result<Option<GitRepoInfo>, GitError> {
    check(&app, &webview, &dir)?;
    blocking(move || repo::open(&dir)).await
}

/// Makes `folder` a new repository on `main`; `folder` must not be in one already.
#[tauri::command]
pub async fn git_init<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    folder: PathBuf,
) -> Result<GitRepoInfo, GitError> {
    from_editor(webview.label())?;
    paths::check_plain_folder(&folder)?;
    granted(&app, &folder)?;
    blocking(move || repo::init(&folder)).await
}

/// The name and email git would sign a commit in the folder's repository with, if set.
#[tauri::command]
pub async fn git_identity<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    dir: PathBuf,
) -> Result<Option<GitSignature>, GitError> {
    check(&app, &webview, &dir)?;
    blocking(move || repo::identity(&dir)).await
}

/// Makes the folder hold exactly `files`, writing only what changed.
#[tauri::command]
pub async fn git_write_folder<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    dir: PathBuf,
    files: Vec<GitFileIn>,
) -> Result<GitWriteResult, GitError> {
    check(&app, &webview, &dir)?;
    blocking(move || {
        let located = repo::locate(&dir)?;
        let state = app.state::<GitFolders>().folder(&located.dir);
        let mut state = state.lock();
        state.write(&located.dir, files)
    })
    .await
}

/// The folder's files as they are on disk.
#[tauri::command]
pub async fn git_read_folder<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    dir: PathBuf,
) -> Result<Vec<GitFileOut>, GitError> {
    check(&app, &webview, &dir)?;
    blocking(move || {
        let located = repo::locate(&dir)?;
        let state = app.state::<GitFolders>().folder(&located.dir);
        let mut state = state.lock();
        state.read(&located.dir)
    })
    .await
}

/// Whether the folder on disk differs from HEAD.
#[tauri::command]
pub async fn git_status<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    dir: PathBuf,
) -> Result<GitStatus, GitError> {
    check(&app, &webview, &dir)?;
    blocking(move || repo::status(&repo::locate(&dir)?)).await
}

/// Commits the folder as it is on disk, and nothing else, with `message` as given.
#[tauri::command]
pub async fn git_commit<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    dir: PathBuf,
    message: String,
    author: Option<GitSignature>,
) -> Result<GitCommitResult, GitError> {
    check(&app, &webview, &dir)?;
    blocking(move || {
        let located = repo::locate(&dir)?;
        // A write in progress finishes first, so the commit holds whole files.
        let state = app.state::<GitFolders>().folder(&located.dir);
        let _writing = state.lock();
        repo::commit(&located, &message, author)
    })
    .await
}

/// Commits `files` as the folder on a Tomadora branch, without touching the checkout.
#[tauri::command]
pub async fn git_commit_on_ref<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    dir: PathBuf,
    ref_name: String,
    files: Vec<GitFileIn>,
    message: String,
    author: Option<GitSignature>,
) -> Result<GitCommitResult, GitError> {
    check(&app, &webview, &dir)?;
    blocking(move || {
        let located = repo::locate(&dir)?;
        repo::commit_on_ref(&located, &ref_name, files, &message, author)
    })
    .await
}

/// The newest `limit` commits that changed the folder.
#[tauri::command]
pub async fn git_log<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    dir: PathBuf,
    limit: u32,
) -> Result<Vec<GitLogEntry>, GitError> {
    check(&app, &webview, &dir)?;
    blocking(move || repo::log(&repo::locate(&dir)?, limit)).await
}

/// The folder's files at `rev`, any revision git names.
#[tauri::command]
pub async fn git_read_tree<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    dir: PathBuf,
    rev: String,
) -> Result<Vec<GitFileOut>, GitError> {
    check(&app, &webview, &dir)?;
    blocking(move || repo::read_tree(&repo::locate(&dir)?, &rev)).await
}

/// Tells the editor, through `git://folder-changed`, when the folder changes from outside.
#[tauri::command]
pub async fn git_watch<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    dir: PathBuf,
) -> Result<(), GitError> {
    check(&app, &webview, &dir)?;
    blocking(move || {
        let located = repo::locate(&dir)?;
        let label = dir.to_string_lossy().into_owned();
        let watching = watch::start(app.clone(), located.dir.clone(), label)?;
        let state = app.state::<GitFolders>().folder(&located.dir);
        let replaced = {
            let mut state = state.lock();
            state.start_watching(&located.dir, watching)?
        };
        // Dropped outside the lock: stopping a watcher may wait for its thread.
        drop(replaced);
        Ok(())
    })
    .await
}

/// Stops telling the editor about the folder's changes.
#[tauri::command]
pub async fn git_unwatch<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    dir: PathBuf,
) -> Result<(), GitError> {
    check(&app, &webview, &dir)?;
    blocking(move || {
        let located = repo::locate(&dir)?;
        let state = app.state::<GitFolders>().folder(&located.dir);
        let stopped = state.lock().stop_watching();
        drop(stopped);
        Ok(())
    })
    .await
}

/// Forevector: Home's Rename and Duplicate for a file in a git folder. Moves the folder to `name`
/// beside it, or with `keep` writes a copy of its files there, then commits that as one change:
/// the new folder added and, for a rename, the old one removed. The new folder is given to the
/// editor with its subfolders. A failed commit puts the folder back, or takes the copy away.
#[tauri::command]
pub async fn git_place<R: Runtime>(
    app: AppHandle<R>,
    webview: Webview<R>,
    dir: PathBuf,
    name: String,
    keep: bool,
    message: String,
    author: Option<GitSignature>,
) -> Result<GitPlaced, GitError> {
    check(&app, &webview, &dir)?;
    let target = crate::files::grants::sibling_path(&dir, &name).ok_or(GitError::BadName(name))?;
    paths::check_folder_name(&target)?;
    blocking(move || {
        let located = repo::locate(&dir)?;
        repo::check_committable(&located.repo)?;
        if target.symlink_metadata().is_ok() {
            return Err(GitError::Taken(target.display().to_string()));
        }
        let folders = app.state::<GitFolders>();
        let from = folders.folder(&located.dir);
        let mut from = from.lock();
        if keep {
            let files = from.read(&located.dir)?;
            let copy = folders.folder(&target);
            let mut copy = copy.lock();
            let files = files
                .into_iter()
                .map(|file| GitFileIn {
                    path: file.path,
                    text: None,
                    base64: Some(file.base64),
                })
                .collect();
            copy.write(&target, files)?;
        } else {
            std::fs::rename(&located.dir, &target)?;
        }
        let undo = || {
            let _ = if keep {
                std::fs::remove_dir_all(&target)
            } else {
                std::fs::rename(&target, &located.dir)
            };
        };
        let placed = repo::locate(&target).and_then(|moved| {
            let commit = if keep {
                repo::commit(&moved, &message, author)
            } else {
                repo::commit_moved(&moved, &located.relative, &message, author)
            }?;
            Ok(GitPlaced {
                dir: target.display().to_string(),
                commit,
            })
        });
        if placed.is_err() {
            undo();
        } else {
            app.fs_scope()
                .allow_directory(&target, true)
                .map_err(|error| GitError::Io(error.to_string()))?;
        }
        placed
    })
    .await
}

#[cfg(test)]
mod tests;
