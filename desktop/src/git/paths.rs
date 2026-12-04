//! Which paths the git commands accept: a `.tomadora` folder by its name, the files inside it by
//! their relative paths, and the real place of a folder that may not exist yet.

use std::ffi::OsStr;
use std::path::{Component, Path, PathBuf};

use super::GitError;

/// A Tomadora git folder's name ends in this.
pub const FOLDER_SUFFIX: &str = ".tomadora";
/// A file being written, before it is moved over the file.
pub const SAVING_SUFFIX: &str = ".saving";
/// The folder of content-addressed assets.
const ASSETS: &str = "assets";
/// SHA-1 in hex.
const ASSET_HASH_LENGTH: usize = 40;

/// `.git`, in any case: the disks macOS formats ignore case.
pub fn is_git_name(name: &OsStr) -> bool {
    name.to_string_lossy().eq_ignore_ascii_case(".git")
}

/// A name the person keeps, which the folder's writes and reads leave alone.
pub fn is_hidden(name: &str) -> bool {
    name.starts_with('.')
}

/// An absolute path with no `..` and nothing named `.git`.
pub fn check_plain_folder(dir: &Path) -> Result<(), GitError> {
    if !dir.is_absolute() {
        return Err(GitError::NotAbsolute);
    }
    for component in dir.components() {
        match component {
            Component::ParentDir => return Err(GitError::BadPath(dir.display().to_string())),
            Component::Normal(name) if is_git_name(name) => return Err(GitError::InsideGitFolder),
            _ => {}
        }
    }
    Ok(())
}

/// A plain folder whose name ends in `.tomadora`.
pub fn check_folder_name(dir: &Path) -> Result<(), GitError> {
    check_plain_folder(dir)?;
    let named = dir
        .file_name()
        .map(|name| name.to_string_lossy().to_ascii_lowercase())
        .is_some_and(|name| name.ends_with(FOLDER_SUFFIX) && name.len() > FOLDER_SUFFIX.len());
    if named {
        Ok(())
    } else {
        Err(GitError::NotTomadoraFolder)
    }
}

/// Whether `path` is itself a link, without following it.
pub fn is_link(path: &Path) -> bool {
    std::fs::symlink_metadata(path).is_ok_and(|meta| meta.file_type().is_symlink())
}

/// The nearest folder of `path` that exists, itself included.
pub fn existing_ancestor(path: &Path) -> Option<&Path> {
    path.ancestors()
        .find(|ancestor| std::fs::symlink_metadata(ancestor).is_ok())
}

/// `path` with its part that exists resolved to its real place, links and all, and the rest
/// appended as given. A folder not made yet has a real place too.
pub fn real_path(path: &Path) -> Result<PathBuf, GitError> {
    let existing = existing_ancestor(path).ok_or(GitError::NotInRepo)?;
    let mut real = std::fs::canonicalize(existing)?;
    if let Ok(rest) = path.strip_prefix(existing) {
        real.push(rest);
    }
    Ok(real)
}

/// Whether `name` is an asset's: the SHA-1 of its bytes in lowercase hex, a dot, an extension.
pub fn is_asset_name(name: &str) -> bool {
    let Some((hash, extension)) = name.split_once('.') else {
        return false;
    };
    hash.len() == ASSET_HASH_LENGTH
        && hash
            .bytes()
            .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
        && !extension.is_empty()
        && extension
            .bytes()
            .all(|byte| matches!(byte, b'a'..=b'z' | b'0'..=b'9'))
}

/// The parts of a file's path relative to the folder, checked: `/` between parts, none empty,
/// hidden, `..`, or a partial save, no backslash or NUL, and assets named by their hash.
pub fn file_parts(path: &str) -> Result<Vec<&str>, GitError> {
    let refuse = || GitError::BadPath(path.to_owned());
    if path.is_empty() || path.starts_with('/') || path.contains(['\\', '\0']) {
        return Err(refuse());
    }
    let parts: Vec<&str> = path.split('/').collect();
    for part in &parts {
        if part.is_empty() || is_hidden(part) || part.ends_with(SAVING_SUFFIX) {
            return Err(refuse());
        }
    }
    if parts.first() == Some(&ASSETS)
        && (parts.len() != 2 || !parts.last().is_some_and(|name| is_asset_name(name)))
    {
        return Err(GitError::BadAsset(path.to_owned()));
    }
    Ok(parts)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn takes_only_tomadora_folders_outside_git() {
        assert!(check_folder_name(Path::new("/repo/designs/Checkout.tomadora")).is_ok());
        assert!(check_folder_name(Path::new("/repo/designs/Checkout.TOMADORA")).is_ok());
        for refused in [
            "/repo/designs/Checkout",
            "/repo/designs/.tomadora",
            "designs/Checkout.tomadora",
            "/repo/../etc/Checkout.tomadora",
            "/repo/.git/Checkout.tomadora",
            "/repo/.GIT/x/Checkout.tomadora",
        ] {
            assert!(check_folder_name(Path::new(refused)).is_err(), "{refused}");
        }
        assert_eq!(
            check_folder_name(Path::new("/repo/.git/a.tomadora")),
            Err(GitError::InsideGitFolder)
        );
    }

    #[test]
    fn names_assets_by_their_hash() {
        let hash = "3f2a7e0b9c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f";
        assert!(is_asset_name(&format!("{hash}.png")));
        assert!(is_asset_name(&format!("{hash}.mp4")));
        for refused in [
            hash.to_owned(),
            format!("{hash}."),
            format!("{hash}.PNG"),
            format!("{hash}.tar.gz"),
            format!("{}.png", hash.to_uppercase()),
            format!("{}.png", &hash[1..]),
            "logo.png".to_owned(),
        ] {
            assert!(!is_asset_name(&refused), "{refused}");
        }
    }

    #[test]
    fn checks_file_paths_inside_the_folder() {
        assert_eq!(
            file_parts("pages/cover_0-1/page.json").unwrap(),
            ["pages", "cover_0-1", "page.json"]
        );
        assert!(file_parts("document.json").is_ok());
        assert!(file_parts("assets/3f2a7e0b9c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f.png").is_ok());
        for refused in [
            "",
            "/etc/passwd",
            "../outside.json",
            "pages/../../outside.json",
            "pages//page.json",
            "pages\\page.json",
            "pages/page.json\0",
            ".git/hooks/pre-commit",
            "pages/.git/config",
            "pages/page.json.saving",
            "./document.json",
        ] {
            assert!(
                matches!(file_parts(refused), Err(GitError::BadPath(_))),
                "{refused:?}"
            );
        }
        for refused in ["assets/logo.png", "assets/a/b.png", "assets"] {
            assert!(
                matches!(file_parts(refused), Err(GitError::BadAsset(_))),
                "{refused}"
            );
        }
    }

    #[test]
    fn resolves_a_folder_not_made_yet() {
        let temp = tempfile::tempdir().unwrap();
        let real = std::fs::canonicalize(temp.path()).unwrap();
        let path = temp.path().join("designs").join("New.tomadora");
        assert_eq!(
            real_path(&path).unwrap(),
            real.join("designs").join("New.tomadora")
        );
    }
}
