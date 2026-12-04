//! A git folder's files on disk: written as the editor hands them over, read back, and hashed,
//! so the watcher can tell the app's own writes from changes made outside it.

use std::collections::{BTreeMap, BTreeSet};
use std::io;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use base64::Engine as _;
use sha2::{Digest, Sha256};

use super::paths::{self, is_hidden, is_link, SAVING_SUFFIX};
use super::watch::Watching;
use super::{GitError, GitFileIn, GitFileOut, GitWriteResult};

const MB: u64 = 1024 * 1024;
/// The largest file the folder holds; GitHub refuses files over 100 MB.
pub const MAX_FILE_BYTES: u64 = 100 * MB;
/// The most a read hands the editor at once.
pub const MAX_FOLDER_BYTES: u64 = 1024 * MB;
/// How deep the folder goes: pages, sections, frames, with room to spare.
const MAX_DEPTH: usize = 16;
/// How many files the folder may hold.
const MAX_FILES: usize = 100_000;

/// A file as last seen: its size and time, which spare hashing it again while they stay, and
/// the hash of its bytes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileStamp {
    len: u64,
    modified: Option<SystemTime>,
    hash: [u8; 32],
}

/// Every file of a folder, by its path relative to it.
pub type Stamps = BTreeMap<String, FileStamp>;

fn sha256(bytes: &[u8]) -> [u8; 32] {
    Sha256::digest(bytes).into()
}

fn stamp(path: &Path, hash: [u8; 32]) -> io::Result<FileStamp> {
    let meta = std::fs::metadata(path)?;
    Ok(FileStamp {
        len: meta.len(),
        modified: meta.modified().ok(),
        hash,
    })
}

/// Whether two sets of files differ in what they hold.
pub fn differs(a: &Stamps, b: &Stamps) -> bool {
    a.len() != b.len()
        || a.iter()
            .zip(b)
            .any(|((path_a, a), (path_b, b))| path_a != path_b || a.hash != b.hash)
}

/// A regular file of the folder: its path relative to it, with `/`, and where it is.
pub struct Listed {
    pub relative: String,
    pub path: PathBuf,
    pub len: u64,
    pub modified: Option<SystemTime>,
}

/// The folder's regular files the app reads, sorted: no hidden names, no links, no partial saves.
/// A folder that does not exist holds none.
pub fn list_files(dir: &Path) -> Result<Vec<Listed>, GitError> {
    let mut files = Vec::new();
    if std::fs::symlink_metadata(dir).is_err() {
        return Ok(files);
    }
    if is_link(dir) {
        return Err(GitError::Link(dir.display().to_string()));
    }
    list_into(dir, "", 0, &mut files)?;
    files.sort_by(|a, b| a.relative.cmp(&b.relative));
    Ok(files)
}

fn list_into(
    dir: &Path,
    prefix: &str,
    depth: usize,
    files: &mut Vec<Listed>,
) -> Result<(), GitError> {
    if depth > MAX_DEPTH {
        return Err(GitError::BadPath(prefix.to_owned()));
    }
    for entry in std::fs::read_dir(dir)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if is_hidden(&name) || name.ends_with(SAVING_SUFFIX) {
            continue;
        }
        let relative = if prefix.is_empty() {
            name
        } else {
            format!("{prefix}/{name}")
        };
        // The entry's own type: a link is never followed.
        let kind = entry.file_type()?;
        if kind.is_dir() {
            list_into(&entry.path(), &relative, depth + 1, files)?;
        } else if kind.is_file() {
            if files.len() >= MAX_FILES {
                return Err(GitError::FolderTooLarge(MAX_FOLDER_BYTES / MB));
            }
            let meta = entry.metadata()?;
            files.push(Listed {
                relative,
                path: entry.path(),
                len: meta.len(),
                modified: meta.modified().ok(),
            });
        }
    }
    Ok(())
}

/// The folder's files with their hashes, reusing `previous` hashes for files whose size and time
/// did not change.
pub fn scan(dir: &Path, previous: &Stamps) -> Result<Stamps, GitError> {
    let mut stamps = Stamps::new();
    for file in list_files(dir)? {
        let kept = previous.get(&file.relative).filter(|old| {
            old.len == file.len && old.modified.is_some() && old.modified == file.modified
        });
        let hash = match kept {
            Some(old) => old.hash,
            None => sha256(&std::fs::read(&file.path)?),
        };
        stamps.insert(
            file.relative,
            FileStamp {
                len: file.len,
                modified: file.modified,
                hash,
            },
        );
    }
    Ok(stamps)
}

/// One file to write: its checked parts and its bytes.
pub struct Decoded<'a> {
    pub relative: &'a str,
    pub parts: Vec<&'a str>,
    pub bytes: Vec<u8>,
}

/// The editor's files checked and decoded: paths inside the folder, assets named by their hash,
/// each listed once and never both a file and a folder, text or Base64, and none too large.
pub fn decode(files: &[GitFileIn]) -> Result<Vec<Decoded<'_>>, GitError> {
    let mut decoded = Vec::with_capacity(files.len());
    let mut seen = BTreeSet::new();
    for file in files {
        let parts = paths::file_parts(&file.path)?;
        if !seen.insert(file.path.as_str()) {
            return Err(GitError::Duplicate(file.path.clone()));
        }
        let bytes = match (&file.text, &file.base64) {
            (Some(text), None) => text.as_bytes().to_vec(),
            (None, Some(encoded)) => base64::engine::general_purpose::STANDARD
                .decode(encoded)
                .map_err(|_| GitError::NotBase64(file.path.clone()))?,
            _ => return Err(GitError::NoContent(file.path.clone())),
        };
        if bytes.len() as u64 > MAX_FILE_BYTES {
            return Err(GitError::TooLarge {
                path: file.path.clone(),
                limit_mb: MAX_FILE_BYTES / MB,
            });
        }
        decoded.push(Decoded {
            relative: &file.path,
            parts,
            bytes,
        });
    }
    // A file may not also be a folder of others: `pages/a` beside `pages/a/b.json`.
    for file in &decoded {
        for end in 1..file.parts.len() {
            let folder = file.parts[..end].join("/");
            if seen.contains(folder.as_str()) {
                return Err(GitError::Duplicate(folder));
            }
        }
    }
    Ok(decoded)
}

/// Makes `parts` folders under `dir`, never through a link; a file in the way is removed, since
/// the files listed are never folders of each other.
fn make_folders(dir: &Path, parts: &[&str]) -> Result<(), GitError> {
    let mut at = dir.to_path_buf();
    for part in parts {
        at.push(part);
        match std::fs::symlink_metadata(&at) {
            Ok(meta) if meta.file_type().is_symlink() => {
                return Err(GitError::Link(at.display().to_string()));
            }
            Ok(meta) if meta.is_dir() => {}
            Ok(_) => {
                std::fs::remove_file(&at)?;
                std::fs::create_dir(&at)?;
            }
            Err(error) if error.kind() == io::ErrorKind::NotFound => std::fs::create_dir(&at)?,
            Err(error) => return Err(error.into()),
        }
    }
    Ok(())
}

/// Writes `bytes` beside `target` and moves them over it, so a failure leaves the file as it was.
fn replace_file(target: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut partial = target.as_os_str().to_owned();
    partial.push(SAVING_SUFFIX);
    let partial = PathBuf::from(partial);
    let written = std::fs::write(&partial, bytes).and_then(|()| std::fs::rename(&partial, target));
    if written.is_err() {
        let _ = std::fs::remove_file(&partial);
    }
    written
}

/// Removes what the folder holds besides `keep`: files and links, then folders left empty. Hidden
/// names are the person's and stay.
fn remove_others(
    dir: &Path,
    prefix: &str,
    keep: &BTreeSet<&str>,
    removed: &mut Vec<String>,
) -> Result<bool, GitError> {
    let mut empty = true;
    for entry in std::fs::read_dir(dir)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if is_hidden(&name) {
            empty = false;
            continue;
        }
        let relative = if prefix.is_empty() {
            name
        } else {
            format!("{prefix}/{name}")
        };
        let kind = entry.file_type()?;
        if kind.is_dir() {
            if remove_others(&entry.path(), &relative, keep, removed)? {
                std::fs::remove_dir(entry.path())?;
            } else {
                empty = false;
            }
        } else if keep.contains(relative.as_str()) {
            empty = false;
        } else {
            // A link is removed itself; what it points at is left alone.
            std::fs::remove_file(entry.path())?;
            if !relative.ends_with(SAVING_SUFFIX) {
                removed.push(relative);
            }
        }
    }
    Ok(empty)
}

/// One folder's state: its files as the app last wrote or read them, and its watcher.
#[derive(Default)]
pub struct FolderState {
    pub known: Stamps,
    watching: Option<Watching>,
}

impl FolderState {
    /// Makes `dir` hold exactly `files`. The hashes are known before anything is written, so the
    /// watcher, which waits for this write, never takes it for a change from outside.
    pub fn write(&mut self, dir: &Path, files: Vec<GitFileIn>) -> Result<GitWriteResult, GitError> {
        let result = self.write_files(dir, &files);
        if result.is_err() {
            // What is on disk now, whatever got written.
            self.known = scan(dir, &self.known).unwrap_or_default();
        }
        result
    }

    fn write_files(&mut self, dir: &Path, files: &[GitFileIn]) -> Result<GitWriteResult, GitError> {
        let decoded = decode(files)?;
        if is_link(dir) {
            return Err(GitError::Link(dir.display().to_string()));
        }
        std::fs::create_dir_all(dir)?;
        let mut result = GitWriteResult::default();
        let mut next = Stamps::new();
        for file in &decoded {
            let (name, folders) = file
                .parts
                .split_last()
                .ok_or_else(|| GitError::BadPath(file.relative.to_owned()))?;
            make_folders(dir, folders)?;
            let mut target = dir.to_path_buf();
            target.extend(folders);
            target.push(name);
            let hash = sha256(&file.bytes);
            let same = match std::fs::symlink_metadata(&target) {
                Ok(meta) if meta.file_type().is_symlink() => {
                    std::fs::remove_file(&target)?;
                    false
                }
                Ok(meta) if meta.is_dir() => {
                    std::fs::remove_dir_all(&target)?;
                    false
                }
                Ok(meta) => {
                    let known = self.known.get(file.relative).is_some_and(|old| {
                        old.hash == hash
                            && old.len == meta.len()
                            && old.modified.is_some()
                            && old.modified == meta.modified().ok()
                    });
                    known
                        || (meta.len() == file.bytes.len() as u64
                            && std::fs::read(&target)? == file.bytes)
                }
                Err(error) if error.kind() == io::ErrorKind::NotFound => false,
                Err(error) => return Err(error.into()),
            };
            if same {
                result.unchanged += 1;
            } else {
                // Known before the bytes land, for the watcher's sake.
                self.known.insert(
                    file.relative.to_owned(),
                    FileStamp {
                        len: file.bytes.len() as u64,
                        modified: None,
                        hash,
                    },
                );
                replace_file(&target, &file.bytes)?;
                result.written.push(file.relative.to_owned());
            }
            next.insert(file.relative.to_owned(), stamp(&target, hash)?);
        }
        let keep: BTreeSet<&str> = next.keys().map(String::as_str).collect();
        remove_others(dir, "", &keep, &mut result.removed)?;
        result.removed.sort();
        self.known = next;
        Ok(result)
    }

    /// The folder's files, its hashes known from here on.
    pub fn read(&mut self, dir: &Path) -> Result<Vec<GitFileOut>, GitError> {
        let mut total = 0u64;
        let mut out = Vec::new();
        let mut stamps = Stamps::new();
        for file in list_files(dir)? {
            if file.len > MAX_FILE_BYTES {
                return Err(GitError::TooLarge {
                    path: file.relative,
                    limit_mb: MAX_FILE_BYTES / MB,
                });
            }
            total += file.len;
            if total > MAX_FOLDER_BYTES {
                return Err(GitError::FolderTooLarge(MAX_FOLDER_BYTES / MB));
            }
            let bytes = std::fs::read(&file.path)?;
            stamps.insert(
                file.relative.clone(),
                FileStamp {
                    len: bytes.len() as u64,
                    modified: file.modified,
                    hash: sha256(&bytes),
                },
            );
            out.push(GitFileOut {
                path: file.relative,
                base64: base64::engine::general_purpose::STANDARD.encode(&bytes),
            });
        }
        self.known = stamps;
        Ok(out)
    }

    /// Whether the folder changed since the app last wrote or read it; each change counts once.
    pub fn changed_outside(&mut self, dir: &Path) -> Result<bool, GitError> {
        let now = scan(dir, &self.known)?;
        let changed = differs(&self.known, &now);
        self.known = now;
        Ok(changed)
    }

    /// Watches the folder with `watching`, knowing its files as they are now unless a write or
    /// read already did; returns the watcher it replaces, to drop outside the lock.
    pub fn start_watching(
        &mut self,
        dir: &Path,
        watching: Watching,
    ) -> Result<Option<Watching>, GitError> {
        if self.known.is_empty() {
            self.known = scan(dir, &Stamps::new())?;
        }
        Ok(self.watching.replace(watching))
    }

    /// Stops watching; returns the watcher, to drop outside the lock.
    pub fn stop_watching(&mut self) -> Option<Watching> {
        self.watching.take()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(path: &str, text: &str) -> GitFileIn {
        GitFileIn {
            path: path.to_owned(),
            text: Some(text.to_owned()),
            base64: None,
        }
    }

    const ASSET: &str = "assets/3f2a7e0b9c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f.png";

    #[test]
    fn writes_only_what_changed_and_removes_the_rest() {
        let temp = tempfile::tempdir().unwrap();
        let dir = temp.path().join("A.tomadora");
        let mut state = FolderState::default();
        let first = state
            .write(
                &dir,
                vec![
                    text("document.json", "{}\n"),
                    text("pages/cover_0-1/page.json", "{\"id\":\"0:1\"}\n"),
                    text("pages/cover_0-1/hero_1-2.json", "{\"id\":\"1:2\"}\n"),
                    GitFileIn {
                        path: ASSET.to_owned(),
                        text: None,
                        base64: Some("iVBORw0K".to_owned()),
                    },
                ],
            )
            .unwrap();
        assert_eq!(first.written.len(), 4);
        assert_eq!(std::fs::read(dir.join(ASSET)).unwrap(), b"\x89PNG\r\n");
        std::fs::write(dir.join(".DS_Store"), b"finder").unwrap();
        std::fs::write(dir.join("pages/notes.txt"), b"stray").unwrap();

        let second = state
            .write(
                &dir,
                vec![
                    text("document.json", "{}\n"),
                    text(
                        "pages/cover_0-1/page.json",
                        "{\"id\":\"0:1\",\"name\":\"Cover\"}\n",
                    ),
                ],
            )
            .unwrap();
        assert_eq!(second.written, ["pages/cover_0-1/page.json"]);
        assert_eq!(second.unchanged, 1);
        assert_eq!(
            second.removed,
            [ASSET, "pages/cover_0-1/hero_1-2.json", "pages/notes.txt"]
        );
        assert!(!dir.join("assets").exists(), "an emptied folder goes");
        assert_eq!(std::fs::read(dir.join(".DS_Store")).unwrap(), b"finder");
        let listed: Vec<String> = list_files(&dir)
            .unwrap()
            .into_iter()
            .map(|f| f.relative)
            .collect();
        assert_eq!(listed, ["document.json", "pages/cover_0-1/page.json"]);
    }

    #[test]
    fn refuses_files_outside_the_folder_and_bad_content() {
        let temp = tempfile::tempdir().unwrap();
        let dir = temp.path().join("A.tomadora");
        let mut state = FolderState::default();
        for (files, expected) in [
            (vec![text("../x.json", "{}")], "BadPath"),
            (vec![text(".git/config", "x")], "BadPath"),
            (vec![text("assets/logo.png", "x")], "BadAsset"),
            (vec![text("a.json", "1"), text("a.json", "2")], "Duplicate"),
            (
                vec![text("pages", "1"), text("pages/a.json", "2")],
                "Duplicate",
            ),
            (
                vec![GitFileIn {
                    path: "a.json".to_owned(),
                    text: None,
                    base64: None,
                }],
                "NoContent",
            ),
            (
                vec![GitFileIn {
                    path: "a.bin".to_owned(),
                    text: None,
                    base64: Some("!!".to_owned()),
                }],
                "NotBase64",
            ),
        ] {
            let error = state.write(&dir, files).unwrap_err();
            assert!(format!("{error:?}").starts_with(expected), "{error:?}");
        }
        assert!(!temp.path().join("x.json").exists());
    }

    #[cfg(unix)]
    #[test]
    fn never_writes_through_a_link() {
        let temp = tempfile::tempdir().unwrap();
        let outside = temp.path().join("outside");
        std::fs::create_dir_all(&outside).unwrap();
        let dir = temp.path().join("A.tomadora");
        std::fs::create_dir_all(&dir).unwrap();
        std::os::unix::fs::symlink(&outside, dir.join("pages")).unwrap();
        let mut state = FolderState::default();
        let error = state
            .write(&dir, vec![text("pages/p_0-1/page.json", "{}")])
            .unwrap_err();
        assert!(matches!(error, GitError::Link(_)), "{error:?}");
        assert_eq!(std::fs::read_dir(&outside).unwrap().count(), 0);

        // A linked file where a listed file goes is replaced, its target left alone.
        std::fs::remove_file(dir.join("pages")).unwrap();
        let target = outside.join("victim.json");
        std::fs::write(&target, b"keep").unwrap();
        std::os::unix::fs::symlink(&target, dir.join("document.json")).unwrap();
        state
            .write(&dir, vec![text("document.json", "{}\n")])
            .unwrap();
        assert_eq!(std::fs::read(&target).unwrap(), b"keep");
        assert!(!is_link(&dir.join("document.json")));

        // The folder itself as a link is refused.
        let linked = temp.path().join("L.tomadora");
        std::os::unix::fs::symlink(&outside, &linked).unwrap();
        assert!(matches!(
            state.write(&linked, vec![text("document.json", "{}")]),
            Err(GitError::Link(_))
        ));
        assert!(!outside.join("document.json").exists());
    }

    #[test]
    fn tells_its_own_writes_from_changes_outside() {
        let temp = tempfile::tempdir().unwrap();
        let dir = temp.path().join("A.tomadora");
        let mut state = FolderState::default();
        state
            .write(
                &dir,
                vec![
                    text("document.json", "{}\n"),
                    text("pages/p_0-1/page.json", "1\n"),
                ],
            )
            .unwrap();
        assert!(!state.changed_outside(&dir).unwrap(), "our own write");
        state
            .write(
                &dir,
                vec![
                    text("document.json", "{}\n"),
                    text("pages/p_0-1/page.json", "2\n"),
                ],
            )
            .unwrap();
        assert!(!state.changed_outside(&dir).unwrap(), "our second write");

        std::fs::write(dir.join("pages/p_0-1/page.json"), b"agent\n").unwrap();
        assert!(state.changed_outside(&dir).unwrap(), "an agent's edit");
        assert!(!state.changed_outside(&dir).unwrap(), "counted once");
        std::fs::write(dir.join(".DS_Store"), b"x").unwrap();
        assert!(
            !state.changed_outside(&dir).unwrap(),
            "hidden files are not the design"
        );
        std::fs::remove_file(dir.join("document.json")).unwrap();
        assert!(state.changed_outside(&dir).unwrap(), "a removed file");

        let mut reader = FolderState::default();
        let files = reader.read(&dir).unwrap();
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].path, "pages/p_0-1/page.json");
        assert!(!reader.changed_outside(&dir).unwrap(), "known once read");
    }
}
