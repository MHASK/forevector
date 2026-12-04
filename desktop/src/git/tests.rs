//! The git module against temporary repositories: commits touch the folder alone, logs list the
//! folder's commits, past versions read back, and the editor never reaches `.git`.

use std::path::{Path, PathBuf};
use std::sync::mpsc::channel;
use std::sync::Arc;
use std::time::Duration;

use git2::{Repository, RepositoryInitOptions, Status, StatusOptions};
use parking_lot::Mutex;

use super::folder::FolderState;
use super::repo::{self, Located};
use super::watch;
use super::{GitError, GitFileIn, GitSignature};

const NAME: &str = "Designs.tomadora";

struct Fixture {
    _temp: tempfile::TempDir,
    root: PathBuf,
    dir: PathBuf,
    state: FolderState,
}

fn text(path: &str, text: &str) -> GitFileIn {
    GitFileIn {
        path: path.to_owned(),
        text: Some(text.to_owned()),
        base64: None,
    }
}

fn person() -> GitSignature {
    GitSignature {
        name: "Ana Designer".to_owned(),
        email: "ana@example.com".to_owned(),
    }
}

/// A repository on `main` with an identity and one commit holding `README.md` and `other.txt`.
fn fixture() -> Fixture {
    let temp = tempfile::tempdir().unwrap();
    let root = std::fs::canonicalize(temp.path()).unwrap().join("repo");
    std::fs::create_dir_all(&root).unwrap();
    let mut options = RepositoryInitOptions::new();
    options.initial_head("main");
    let repo = Repository::init_opts(&root, &options).unwrap();
    let mut config = repo.config().unwrap();
    config.set_str("user.name", "Ana Designer").unwrap();
    config.set_str("user.email", "ana@example.com").unwrap();
    std::fs::write(root.join("README.md"), "# Code\n").unwrap();
    std::fs::write(root.join("other.txt"), "one\n").unwrap();
    git(&root, &["add", "README.md", "other.txt"]);
    git(&root, &["commit", "-q", "-m", "Start"]);
    let dir = root.join("designs").join(NAME);
    Fixture {
        _temp: temp,
        root,
        dir,
        state: FolderState::default(),
    }
}

/// Runs the git program, as a person would in a terminal, with hooks and global settings off.
fn git(root: &Path, args: &[&str]) -> String {
    let output = std::process::Command::new("git")
        .args([
            "-c",
            "core.hooksPath=/dev/null",
            "-c",
            "commit.gpgsign=false",
        ])
        .args(args)
        .current_dir(root)
        .env("GIT_CONFIG_GLOBAL", "/dev/null")
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .output()
        .unwrap();
    assert!(
        output.status.success(),
        "git {args:?}: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8(output.stdout).unwrap()
}

impl Fixture {
    fn write(&mut self, files: Vec<GitFileIn>) {
        self.state.write(&self.dir, files).unwrap();
    }

    fn located(&self) -> Located {
        repo::locate(&self.dir).unwrap()
    }

    fn commit(&self, message: &str) -> super::GitCommitResult {
        repo::commit(&self.located(), message, None).unwrap()
    }

    fn repo(&self) -> Repository {
        Repository::open(&self.root).unwrap()
    }
}

fn design_v1() -> Vec<GitFileIn> {
    vec![
        text("document.json", "{\n  \"format\": \"tomadora\"\n}\n"),
        text(
            "pages/cover_0-1/page.json",
            "{\n  \"id\": \"0:1\",\n  \"name\": \"Cover\"\n}\n",
        ),
        text(
            "pages/cover_0-1/hero_1-2.json",
            "{\n  \"id\": \"1:2\",\n  \"type\": \"FRAME\",\n  \"name\": \"Hero\",\n  \"width\": 1440\n}\n",
        ),
    ]
}

fn design_v2() -> Vec<GitFileIn> {
    let mut files = design_v1();
    files[2] = text(
        "pages/cover_0-1/hero_1-2.json",
        "{\n  \"id\": \"1:2\",\n  \"type\": \"FRAME\",\n  \"name\": \"Hero\",\n  \"width\": 1280\n}\n",
    );
    files
}

#[test]
fn finds_the_repository_and_its_branch() {
    let f = fixture();
    let info = repo::open(&f.dir).unwrap().unwrap();
    assert_eq!(Path::new(&info.root), f.root);
    assert_eq!(info.name, "repo");
    assert_eq!(info.branch.as_deref(), Some("main"));
    assert!(info.head.is_some());
    assert!(!info.detached && !info.unborn && !info.bare && !info.uses_lfs);
    assert_eq!(info.state, "clean");
    let located = f.located();
    assert_eq!(located.relative, format!("designs/{NAME}"));
    assert_eq!(repo::identity(&f.dir).unwrap(), Some(person()));

    let elsewhere = tempfile::tempdir().unwrap();
    assert_eq!(repo::open(&elsewhere.path().join(NAME)).unwrap(), None);
    assert!(matches!(
        repo::locate(&f.root.join("designs/Plain")),
        Err(GitError::NotTomadoraFolder)
    ));
    assert!(matches!(
        repo::locate(&f.root.join(".git/x.tomadora")),
        Err(GitError::InsideGitFolder)
    ));
}

#[test]
fn makes_a_repository_on_main() {
    let temp = tempfile::tempdir().unwrap();
    let folder = temp.path().join("new");
    let info = repo::init(&folder).unwrap();
    assert_eq!(info.branch.as_deref(), Some("main"));
    assert!(info.unborn);
    assert!(matches!(
        repo::init(&folder.join("inside")),
        Err(GitError::AlreadyInRepo)
    ));
}

#[test]
fn commits_the_folder_alone_and_leaves_what_the_person_staged() {
    let mut f = fixture();
    // The person's own work: a staged change and an unstaged one, outside the folder.
    std::fs::write(f.root.join("other.txt"), "two (staged)\n").unwrap();
    git(&f.root, &["add", "other.txt"]);
    std::fs::write(f.root.join("README.md"), "# Code, unstaged\n").unwrap();
    let staged_before = git(&f.root, &["diff", "--cached", "--name-status"]);

    f.write(design_v1());
    let made = f.commit("Save version: First look\n\nTomadora-Version: First look\n");
    assert!(!made.skipped);
    assert_eq!(made.summary, "Save version: First look");

    // The commit holds HEAD's tree plus the folder: other.txt as committed before, not staged.
    let repo = f.repo();
    let head = repo.head().unwrap().peel_to_commit().unwrap();
    assert_eq!(head.id().to_string(), made.oid.clone().unwrap());
    assert_eq!(
        head.message().unwrap(),
        "Save version: First look\n\nTomadora-Version: First look\n",
        "the message is kept verbatim"
    );
    assert_eq!(head.author().name(), Some("Ana Designer"));
    let tree = head.tree().unwrap();
    let other = tree.get_path(Path::new("other.txt")).unwrap();
    assert_eq!(repo.find_blob(other.id()).unwrap().content(), b"one\n");
    assert!(tree
        .get_path(Path::new(&format!(
            "designs/{NAME}/pages/cover_0-1/hero_1-2.json"
        )))
        .is_ok());
    let changed = git(&f.root, &["show", "--name-only", "--format=", "HEAD"]);
    assert_eq!(
        changed.lines().collect::<Vec<_>>(),
        [
            "designs/Designs.tomadora/document.json",
            "designs/Designs.tomadora/pages/cover_0-1/hero_1-2.json",
            "designs/Designs.tomadora/pages/cover_0-1/page.json",
        ]
    );

    // The person's staged change is still staged, the unstaged one still unstaged.
    assert_eq!(
        git(&f.root, &["diff", "--cached", "--name-status"]),
        staged_before
    );
    assert_eq!(
        std::fs::read_to_string(f.root.join("README.md")).unwrap(),
        "# Code, unstaged\n"
    );
    let status = git(&f.root, &["status", "--porcelain"]);
    assert_eq!(
        status, " M README.md\nM  other.txt\n",
        "and the folder is clean"
    );
    assert!(repo::status(&f.located()).unwrap().clean);
}

#[test]
fn makes_no_empty_commit() {
    let mut f = fixture();
    f.write(design_v1());
    let first = f.commit("First");
    assert!(!first.skipped);
    f.write(design_v1());
    let again = f.commit("Again");
    assert!(again.skipped);
    assert_eq!(again.oid, None);
    assert_eq!(
        f.repo().head().unwrap().target().unwrap().to_string(),
        first.oid.unwrap()
    );
}

#[test]
fn makes_the_first_commit_of_a_new_repository() {
    let temp = tempfile::tempdir().unwrap();
    let root = std::fs::canonicalize(temp.path()).unwrap();
    repo::init(&root).unwrap();
    let dir = root.join(NAME);
    let mut state = FolderState::default();
    state.write(&dir, design_v1()).unwrap();
    let made = repo::commit(
        &repo::locate(&dir).unwrap(),
        "Start the design",
        Some(person()),
    )
    .unwrap();
    assert!(!made.skipped);
    let repo = Repository::open(&root).unwrap();
    let head = repo.head().unwrap();
    assert_eq!(head.shorthand(), Some("main"));
    assert_eq!(head.peel_to_commit().unwrap().parent_count(), 0);
}

#[test]
fn refuses_a_detached_head_or_a_merge_in_progress() {
    let mut f = fixture();
    f.write(design_v1());
    let repo = f.repo();
    let head = repo.head().unwrap().target().unwrap();
    repo.set_head_detached(head).unwrap();
    assert!(matches!(
        repo::commit(&f.located(), "x", None),
        Err(GitError::Detached)
    ));
    repo.set_head("refs/heads/main").unwrap();

    std::fs::write(f.root.join(".git/MERGE_HEAD"), format!("{head}\n")).unwrap();
    assert_eq!(
        repo::commit(&f.located(), "x", None).unwrap_err(),
        GitError::InProgress("merge".to_owned())
    );
    assert_eq!(repo::open(&f.dir).unwrap().unwrap().state, "merge");
}

#[test]
fn asks_for_an_identity_when_git_has_none() {
    let mut f = fixture();
    let repo = f.repo();
    let mut config = repo
        .config()
        .unwrap()
        .open_level(git2::ConfigLevel::Local)
        .unwrap();
    config.remove("user.name").unwrap();
    f.write(design_v1());
    // A global identity on this machine would answer; only check the message when none does.
    if repo::identity(&f.dir).unwrap().is_none() {
        assert_eq!(
            repo::commit(&f.located(), "x", None).unwrap_err(),
            GitError::NoIdentity
        );
    }
    assert!(
        !repo::commit(&f.located(), "x", Some(person()))
            .unwrap()
            .skipped
    );
}

#[test]
fn lists_only_commits_that_changed_the_folder() {
    let mut f = fixture();
    f.write(design_v1());
    f.commit("Save version: First look");
    std::fs::write(f.root.join("other.txt"), "code change\n").unwrap();
    git(&f.root, &["commit", "-q", "-am", "Code only"]);
    f.write(design_v2());
    f.commit("Checkpoint");
    let log = repo::log(&f.located(), 10).unwrap();
    let summaries: Vec<&str> = log.iter().map(|entry| entry.summary.as_str()).collect();
    assert_eq!(summaries, ["Checkpoint", "Save version: First look"]);
    assert_eq!(log[0].author, "Ana Designer");
    assert_eq!(log[0].email, "ana@example.com");
    assert!(log[0].time > 0);
    assert_eq!(repo::log(&f.located(), 1).unwrap().len(), 1);
}

#[test]
fn reads_a_past_version() {
    let mut f = fixture();
    f.write(design_v1());
    let first = f.commit("First").oid.unwrap();
    f.write(design_v2());
    f.commit("Second");
    let past = repo::read_tree(&f.located(), &first).unwrap();
    let hero = past
        .iter()
        .find(|file| file.path == "pages/cover_0-1/hero_1-2.json")
        .unwrap();
    use base64::Engine as _;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(&hero.base64)
        .unwrap();
    assert!(String::from_utf8(bytes).unwrap().contains("1440"));
    assert_eq!(past.len(), 3);
    assert!(matches!(
        repo::read_tree(&f.located(), "no-such-branch"),
        Err(GitError::Revision(_))
    ));
    assert!(matches!(
        repo::read_tree(&f.located(), "HEAD~2"),
        Err(GitError::NotAtRevision(_))
    ));
}

#[test]
fn reports_the_folder_against_head() {
    let mut f = fixture();
    let located = f.located();
    f.write(design_v1());
    let status = repo::status(&located).unwrap();
    assert!(!status.clean);
    assert_eq!(status.changed.len(), 3);
    f.commit("First");
    assert!(repo::status(&located).unwrap().clean);
    f.write(design_v2());
    assert_eq!(
        repo::status(&located).unwrap().changed,
        ["pages/cover_0-1/hero_1-2.json"]
    );
    // An ignored file the folder holds is committed like the others, so it counts.
    std::fs::write(f.root.join(".gitignore"), "*.json\n").unwrap();
    assert_eq!(
        repo::status(&located).unwrap().changed,
        ["pages/cover_0-1/hero_1-2.json"]
    );
    std::fs::write(f.dir.join(".DS_Store"), b"x").unwrap();
    assert_eq!(
        repo::status(&located).unwrap().changed.len(),
        1,
        "hidden names do not count"
    );
}

#[test]
fn keeps_hidden_files_as_head_has_them() {
    let mut f = fixture();
    f.write(design_v1());
    std::fs::write(f.dir.join(".gitattributes"), "*.json text eol=lf\n").unwrap();
    git(&f.root, &["add", "-A"]);
    git(&f.root, &["commit", "-q", "-m", "Person adds attributes"]);
    f.write(design_v2());
    f.commit("Checkpoint");
    let repo = f.repo();
    let tree = repo.head().unwrap().peel_to_tree().unwrap();
    assert!(tree
        .get_path(Path::new(&format!("designs/{NAME}/.gitattributes")))
        .is_ok());
    assert_eq!(git(&f.root, &["status", "--porcelain"]), "");
}

#[test]
fn commits_a_moved_folder_as_a_rename() {
    let mut f = fixture();
    f.write(design_v1());
    std::fs::write(f.dir.join(".gitattributes"), "*.json text eol=lf\n").unwrap();
    git(&f.root, &["add", "-A"]);
    git(&f.root, &["commit", "-q", "-m", "First"]);
    let from = f.located().relative;
    let moved = f.root.join("designs").join("Checkout.tomadora");
    std::fs::rename(&f.dir, &moved).unwrap();
    let made = repo::commit_moved(
        &repo::locate(&moved).unwrap(),
        &from,
        "Rename Designs to Checkout",
        None,
    )
    .unwrap();
    assert!(!made.skipped);
    let repo = f.repo();
    let tree = repo.head().unwrap().peel_to_tree().unwrap();
    assert!(tree
        .get_path(Path::new(&format!("designs/{NAME}")))
        .is_err());
    for kept in [
        "document.json",
        "pages/cover_0-1/page.json",
        ".gitattributes",
    ] {
        assert!(
            tree.get_path(Path::new(&format!("designs/Checkout.tomadora/{kept}")))
                .is_ok(),
            "{kept}"
        );
    }
    assert_eq!(git(&f.root, &["status", "--porcelain"]), "");
    let renames = git(
        &f.root,
        &["show", "-M", "--name-status", "--format=", "HEAD"],
    );
    assert!(
        renames.lines().all(|line| line.starts_with('R')),
        "{renames}"
    );
}

#[test]
fn removes_the_folder_from_the_commit_when_it_is_gone() {
    let mut f = fixture();
    f.write(design_v1());
    f.commit("First");
    std::fs::remove_dir_all(&f.dir).unwrap();
    let made = f.commit("Remove the design");
    assert!(!made.skipped);
    let repo = f.repo();
    let tree = repo.head().unwrap().peel_to_tree().unwrap();
    assert!(tree.get_path(Path::new("designs")).is_err());
    assert_eq!(git(&f.root, &["status", "--porcelain"]), "");
}

#[test]
fn commits_on_a_task_branch_without_touching_the_checkout() {
    let mut f = fixture();
    f.write(design_v1());
    f.commit("First");
    std::fs::write(f.root.join("other.txt"), "staged\n").unwrap();
    git(&f.root, &["add", "other.txt"]);
    let head_before = f.repo().head().unwrap().target().unwrap();
    let index_before = std::fs::read(f.root.join(".git/index")).unwrap();
    let status_before = git(&f.root, &["status", "--porcelain"]);
    let hero_before = std::fs::read(f.dir.join("pages/cover_0-1/hero_1-2.json")).unwrap();

    let branch = "refs/heads/tomadora/landing-edits-b12";
    let first =
        repo::commit_on_ref(&f.located(), branch, design_v2(), "Edits to Landing", None).unwrap();
    assert!(!first.skipped);
    let mut v3 = design_v2();
    v3.push(text(
        "pages/cover_0-1/badge_1-9.json",
        "{\n  \"id\": \"1:9\"\n}\n",
    ));
    let second =
        repo::commit_on_ref(&f.located(), branch, v3.clone(), "Add a badge", None).unwrap();
    let again = repo::commit_on_ref(&f.located(), branch, v3, "Nothing new", None).unwrap();
    assert!(again.skipped);

    let repo = f.repo();
    let tip = repo
        .find_reference(branch)
        .unwrap()
        .peel_to_commit()
        .unwrap();
    assert_eq!(tip.id().to_string(), second.oid.unwrap());
    assert_eq!(tip.parent(0).unwrap().id().to_string(), first.oid.unwrap());
    assert_eq!(tip.parent(0).unwrap().parent(0).unwrap().id(), head_before);
    // The branch carries HEAD's other files as committed, never the staged change.
    let other = tip
        .tree()
        .unwrap()
        .get_path(Path::new("other.txt"))
        .unwrap();
    assert_eq!(repo.find_blob(other.id()).unwrap().content(), b"one\n");

    assert_eq!(repo.head().unwrap().target().unwrap(), head_before);
    assert_eq!(
        std::fs::read(f.root.join(".git/index")).unwrap(),
        index_before
    );
    assert_eq!(git(&f.root, &["status", "--porcelain"]), status_before);
    assert_eq!(
        std::fs::read(f.dir.join("pages/cover_0-1/hero_1-2.json")).unwrap(),
        hero_before
    );
    assert!(!f.dir.join("pages/cover_0-1/badge_1-9.json").exists());

    for refused in [
        "refs/heads/main",
        "refs/heads/feature",
        "refs/heads/tomadora/",
        "refs/heads/tomadora/a..b",
        "HEAD",
    ] {
        assert!(
            matches!(
                repo::commit_on_ref(&f.located(), refused, design_v2(), "x", None),
                Err(GitError::BadRef(_))
            ),
            "{refused}"
        );
    }
    git(&f.root, &["stash", "-q"]);
    git(&f.root, &["checkout", "-q", "tomadora/landing-edits-b12"]);
    assert_eq!(
        repo::commit_on_ref(&f.located(), branch, design_v1(), "x", None).unwrap_err(),
        GitError::CheckedOutRef(branch.to_owned())
    );
}

#[cfg(unix)]
#[test]
fn refuses_links_out_of_the_repository() {
    let f = fixture();
    let outside = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(f.root.join("designs")).unwrap();
    std::os::unix::fs::symlink(outside.path(), f.dir.clone()).unwrap();
    assert!(matches!(repo::locate(&f.dir), Err(GitError::Link(_))));

    // A folder reached through a link above it is worked on where it really is.
    let linked = f.root.join("linked");
    std::os::unix::fs::symlink(outside.path(), &linked).unwrap();
    assert!(matches!(
        repo::locate(&linked.join(NAME)),
        Err(GitError::NotInRepo)
    ));
}

/// The editor's capability denies `.git` everywhere, matched as Tauri's file scope matches it:
/// a separator only by a separator, and on Unix a leading dot only by a dot.
#[test]
fn the_editor_never_reaches_git_folders() {
    let capability: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(
            Path::new(env!("CARGO_MANIFEST_DIR")).join("capabilities/default.json"),
        )
        .unwrap(),
    )
    .unwrap();
    let scope = capability["permissions"]
        .as_array()
        .unwrap()
        .iter()
        .find(|permission| permission["identifier"] == "fs:scope")
        .unwrap();
    let denied: Vec<glob::Pattern> = scope["deny"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|entry| entry["path"].as_str())
        .filter(|path| !path.starts_with('$'))
        .map(|path| glob::Pattern::new(path).unwrap())
        .collect();
    let options = glob::MatchOptions {
        case_sensitive: true,
        require_literal_separator: true,
        require_literal_leading_dot: cfg!(unix),
    };
    let is_denied = |path: &str| {
        denied
            .iter()
            .any(|p| p.matches_path_with(Path::new(path), options))
    };
    for path in [
        "/Users/x/repo/.git",
        "/Users/x/repo/.git/hooks/pre-commit",
        "/Users/x/repo/.git/config",
        "/Users/x/repo/designs/sub/.git/HEAD",
    ] {
        assert!(is_denied(path), "{path} should be denied");
    }
    for path in [
        "/Users/x/repo/designs/A.tomadora/pages/p_0-1/page.json",
        "/Users/x/repo/.gitignore",
        "/Users/x/repo/designs/A.tomadora/document.json",
    ] {
        assert!(!is_denied(path), "{path} should stay reachable");
    }
}

#[test]
fn a_status_check_matches_git_itself() {
    let mut f = fixture();
    f.write(design_v1());
    f.commit("First");
    let repo = f.repo();
    let mut options = StatusOptions::new();
    options
        .include_untracked(true)
        .pathspec(format!("designs/{NAME}"));
    let statuses = repo.statuses(Some(&mut options)).unwrap();
    assert!(statuses
        .iter()
        .all(|entry| entry.status() == Status::CURRENT));
}

#[test]
fn git_log_shows_design_changes_line_by_line() {
    let mut f = fixture();
    f.write(design_v1());
    f.commit("First look");
    f.write(design_v2());
    f.commit("Narrow the hero");
    let folder = format!("designs/{NAME}");
    let log = git(&f.root, &["log", "-p", "-1", "--format=%s", "--", &folder]);
    assert!(log.starts_with("Narrow the hero\n"), "{log}");
    assert!(
        log.contains(&format!("+++ b/{folder}/pages/cover_0-1/hero_1-2.json\n")),
        "{log}"
    );
    assert!(
        log.contains("-  \"width\": 1440\n+  \"width\": 1280\n"),
        "{log}"
    );
    assert!(!log.contains("Binary files"), "{log}");
}

#[test]
fn the_watcher_ignores_the_apps_own_writes() {
    let mut f = fixture();
    f.write(design_v1());
    let dir = f.dir.clone();
    let state = Arc::new(Mutex::new(std::mem::take(&mut f.state)));
    let (sent, events) = channel();
    let watching = watch::watch_folder(dir.clone(), Arc::clone(&state), move || {
        let _ = sent.send(());
    })
    .unwrap();

    state.lock().write(&dir, design_v2()).unwrap();
    state.lock().write(&dir, design_v1()).unwrap();
    assert!(
        events.recv_timeout(Duration::from_millis(1500)).is_err(),
        "the app's own writes"
    );

    std::fs::write(
        dir.join("pages/cover_0-1/page.json"),
        "{\"edited\": \"by an agent\"}\n",
    )
    .unwrap();
    assert!(
        events.recv_timeout(Duration::from_secs(10)).is_ok(),
        "a change from outside"
    );
    assert!(
        events.recv_timeout(Duration::from_millis(1500)).is_err(),
        "told once"
    );
    drop(watching);
}
