//! Documents and links a launch names in its arguments.

use std::path::{Path, PathBuf};

pub fn file_association_path(path: &Path) -> Option<PathBuf> {
    let path = path.canonicalize().ok()?;
    if !path.is_file() {
        return None;
    }
    let ext = path.extension()?.to_string_lossy().to_lowercase();
    matches!(
        ext.as_str(),
        "fig" | "jam" | "deck" | "pen" | "sketch" | "drawio" | "dio" | "mmd" | "mermaid"
    )
    .then_some(path)
}

fn path_from_arg(arg: String, cwd: &Path) -> Option<PathBuf> {
    if arg.starts_with('-') {
        return None;
    }

    if let Ok(url) = tauri::Url::parse(&arg) {
        if let Ok(path) = url.to_file_path() {
            return Some(path);
        }
    }

    let path = PathBuf::from(arg);
    Some(if path.is_absolute() {
        path
    } else {
        cwd.join(path)
    })
}

pub fn open_paths_from_args(args: Vec<String>, cwd: &Path) -> Vec<PathBuf> {
    args.into_iter()
        .filter_map(|arg| path_from_arg(arg, cwd))
        .filter_map(|path| file_association_path(&path))
        .collect()
}

/// The app's links (`tomadora://`, and the older `forevector://` and `openpencil://`) among a
/// second launch's arguments: Windows and Linux start a new process for a link, and the
/// single-instance plugin hands its arguments to this one.
#[cfg(all(
    any(target_os = "macos", windows, target_os = "linux"),
    not(feature = "native-test")
))]
pub fn deep_links_from_args(args: &[String]) -> Vec<url::Url> {
    // Forevector: any of the app's schemes (`links::SCHEMES`), not only upstream's.
    args.iter()
        .filter_map(|arg| url::Url::parse(arg).ok())
        .filter(|url| super::links::is_app_scheme(url.scheme()) && url.has_host())
        .collect()
}

pub fn startup_open_paths() -> Vec<PathBuf> {
    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    open_paths_from_args(std::env::args().skip(1).collect(), &cwd)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::launch::temp_tree::TempTree;

    #[cfg(all(
        any(target_os = "macos", windows, target_os = "linux"),
        not(feature = "native-test")
    ))]
    #[test]
    fn takes_links_of_any_app_scheme_from_a_second_launch() {
        let args = [
            "--flag".to_string(),
            "tomadora://cloud?url=https%3A%2F%2Fcloud.example.com".to_string(),
            "forevector://join?room=abcdefghijklmnopqrstuvwxyz012345".to_string(),
            "openpencil://open?file=a.pen".to_string(),
            "https://example.com".to_string(),
            "tomadora:no-host".to_string(),
            "forevector:no-host".to_string(),
            "designs/a.fig".to_string(),
        ];
        let links: Vec<String> = deep_links_from_args(&args)
            .iter()
            .map(url::Url::to_string)
            .collect();
        assert_eq!(
            links,
            [
                "tomadora://cloud?url=https%3A%2F%2Fcloud.example.com",
                "forevector://join?room=abcdefghijklmnopqrstuvwxyz012345",
                "openpencil://open?file=a.pen"
            ]
        );
    }

    #[test]
    fn opens_documents_named_by_relative_absolute_and_file_url_arguments() {
        let tree = TempTree::new();
        let design = tree.file("designs/a.fig");
        let notes = tree.file("notes.txt");
        let url = tauri::Url::from_file_path(&design).expect("a file URL");
        let args = vec![
            "--flag".to_string(),
            "designs/a.fig".to_string(),
            notes.to_string_lossy().into_owned(),
            "missing.fig".to_string(),
            url.to_string(),
        ];

        let design = design.canonicalize().expect("the design exists");
        assert_eq!(
            open_paths_from_args(args, tree.path()),
            vec![design.clone(), design]
        );
    }
}
