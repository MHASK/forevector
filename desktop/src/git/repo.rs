//! The repository a git folder is in: finding it, its branch and state, and committing, logging
//! and reading the folder alone.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

use base64::Engine as _;
use git2::{
    DiffOptions, ErrorCode, FileMode, ObjectType, Oid, Repository, RepositoryInitOptions,
    RepositoryState, Signature, Tree, TreeWalkMode, TreeWalkResult,
};

use super::folder::{self, MAX_FILE_BYTES, MAX_FOLDER_BYTES};
use super::paths::{self, is_git_name, is_hidden, is_link, SAVING_SUFFIX};
use super::{
    GitCommitResult, GitError, GitFileIn, GitFileOut, GitLogEntry, GitRepoInfo, GitSignature,
    GitStatus,
};

/// The branch a new repository starts on.
const INITIAL_BRANCH: &str = "main";
/// The branches Tomadora commits to without a checkout: task branches and agents' branches.
const OWN_REF_PREFIXES: [&str; 2] = ["refs/heads/tomadora/", "refs/heads/agents/"];
/// How far back a log looks for commits that changed the folder.
const MAX_LOG_SCAN: usize = 20_000;
const MB: u64 = 1024 * 1024;

/// A git folder and its repository: the folder's real path, the working folder's, and the
/// folder's path inside the repository with `/`.
pub struct Located {
    pub repo: Repository,
    pub root: PathBuf,
    pub dir: PathBuf,
    pub relative: String,
}

fn discover(start: &Path) -> Result<Option<Repository>, GitError> {
    match Repository::discover(start) {
        Ok(repo) => Ok(Some(repo)),
        Err(error) if error.code() == ErrorCode::NotFound => Ok(None),
        Err(error) => Err(error.into()),
    }
}

/// Finds the repository `dir` is in, checking that `dir` lies inside its working folder, is not
/// a link itself, and is named for Tomadora.
pub fn locate(dir: &Path) -> Result<Located, GitError> {
    paths::check_folder_name(dir)?;
    if is_link(dir) {
        return Err(GitError::Link(dir.display().to_string()));
    }
    let real = paths::real_path(dir)?;
    // A link above the folder may lead into a `.git`.
    if real.components().any(|part| is_git_name(part.as_os_str())) {
        return Err(GitError::InsideGitFolder);
    }
    let start = paths::existing_ancestor(&real).ok_or(GitError::NotInRepo)?;
    let repo = discover(start)?.ok_or(GitError::NotInRepo)?;
    let workdir = repo.workdir().ok_or(GitError::Bare)?;
    let root = std::fs::canonicalize(workdir)?;
    let inside = real
        .strip_prefix(&root)
        .map_err(|_| GitError::OutsideRepo)?;
    if inside.as_os_str().is_empty() {
        return Err(GitError::OutsideRepo);
    }
    let relative = inside
        .components()
        .map(|part| part.as_os_str().to_string_lossy())
        .collect::<Vec<_>>()
        .join("/");
    Ok(Located {
        repo,
        root,
        dir: real,
        relative,
    })
}

fn state_name(state: RepositoryState) -> &'static str {
    match state {
        RepositoryState::Clean => "clean",
        RepositoryState::Merge => "merge",
        RepositoryState::Revert | RepositoryState::RevertSequence => "revert",
        RepositoryState::CherryPick | RepositoryState::CherryPickSequence => "cherry-pick",
        RepositoryState::Bisect => "bisect",
        RepositoryState::Rebase
        | RepositoryState::RebaseInteractive
        | RepositoryState::RebaseMerge => "rebase",
        RepositoryState::ApplyMailbox | RepositoryState::ApplyMailboxOrRebase => "apply-mailbox",
    }
}

/// The branch HEAD names, as `refs/heads/<name>`, also before its first commit.
fn head_branch_ref(repo: &Repository) -> Option<String> {
    let head = repo.find_reference("HEAD").ok()?;
    head.symbolic_target()
        .filter(|target| target.starts_with("refs/heads/"))
        .map(str::to_owned)
}

fn is_unborn(repo: &Repository) -> bool {
    matches!(repo.head(), Err(error) if error.code() == ErrorCode::UnbornBranch)
}

/// What the editor shows of the repository at `root`.
pub fn info(repo: &Repository, root: &Path) -> GitRepoInfo {
    let detached = repo.head_detached().unwrap_or(false);
    let branch = if detached {
        None
    } else {
        head_branch_ref(repo).map(|name| name.trim_start_matches("refs/heads/").to_owned())
    };
    let uses_lfs = std::fs::read_to_string(root.join(".gitattributes"))
        .is_ok_and(|attributes| attributes.contains("filter=lfs"));
    GitRepoInfo {
        root: root.to_string_lossy().into_owned(),
        name: root
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default(),
        branch,
        head: repo
            .head()
            .ok()
            .and_then(|head| head.target())
            .map(|oid| oid.to_string()),
        detached,
        unborn: is_unborn(repo),
        state: state_name(repo.state()).to_owned(),
        bare: repo.is_bare(),
        uses_lfs,
    }
}

/// The repository `dir` is in, or none.
pub fn open(dir: &Path) -> Result<Option<GitRepoInfo>, GitError> {
    match locate(dir) {
        Ok(located) => Ok(Some(info(&located.repo, &located.root))),
        Err(GitError::NotInRepo) => Ok(None),
        Err(error) => Err(error),
    }
}

/// Makes `folder` a repository on `main`, refusing one already inside a repository.
pub fn init(folder: &Path) -> Result<GitRepoInfo, GitError> {
    paths::check_plain_folder(folder)?;
    if is_link(folder) {
        return Err(GitError::Link(folder.display().to_string()));
    }
    std::fs::create_dir_all(folder)?;
    let real = std::fs::canonicalize(folder)?;
    if discover(&real)?.is_some() {
        return Err(GitError::AlreadyInRepo);
    }
    let mut options = RepositoryInitOptions::new();
    options.initial_head(INITIAL_BRANCH).no_reinit(true);
    let repo = Repository::init_opts(&real, &options)?;
    Ok(info(&repo, &real))
}

fn config_signature(config: &git2::Config) -> Option<GitSignature> {
    let name = config.get_string("user.name").ok()?;
    let email = config.get_string("user.email").ok()?;
    (!name.trim().is_empty() && !email.trim().is_empty()).then_some(GitSignature { name, email })
}

/// The name and email git signs with in `dir`'s repository, or in git's own settings when `dir`
/// is in none.
pub fn identity(dir: &Path) -> Result<Option<GitSignature>, GitError> {
    let config = match locate(dir) {
        Ok(located) => located.repo.config()?,
        Err(GitError::NotInRepo) => git2::Config::open_default()?,
        Err(error) => return Err(error),
    };
    Ok(config_signature(&config))
}

/// The tree of the folder inside `tree`, if it has one there.
fn subtree_id(tree: &Tree<'_>, relative: &str) -> Option<Oid> {
    let entry = tree.get_path(Path::new(relative)).ok()?;
    (entry.kind() == Some(ObjectType::Tree)).then(|| entry.id())
}

fn head_tree(repo: &Repository) -> Result<Option<Tree<'_>>, GitError> {
    match repo.head() {
        Ok(head) => Ok(Some(head.peel_to_tree()?)),
        Err(error) if error.code() == ErrorCode::UnbornBranch => Ok(None),
        Err(error) => Err(error.into()),
    }
}

/// Whether a path inside the folder has a hidden part, which the person keeps.
fn has_hidden_part(relative: &str) -> bool {
    relative.split('/').any(is_hidden)
}

/// Which of the folder's files differ between HEAD and the disk, ignoring the index. Every file
/// the folder holds counts, ignored or not, as its commits hold them all; hidden names and links
/// do not.
pub fn status(located: &Located) -> Result<GitStatus, GitError> {
    let repo = &located.repo;
    let tree = head_tree(repo)?;
    let mut options = DiffOptions::new();
    options
        .pathspec(format!("{}/", located.relative))
        .disable_pathspec_match(true)
        .include_untracked(true)
        .recurse_untracked_dirs(true)
        .include_ignored(true)
        .recurse_ignored_dirs(true)
        .include_typechange(true);
    let diff = repo.diff_tree_to_workdir(tree.as_ref(), Some(&mut options))?;
    let prefix = format!("{}/", located.relative);
    let mut changed = BTreeSet::new();
    for delta in diff.deltas() {
        for file in [delta.old_file(), delta.new_file()] {
            let Some(path) = file.path() else { continue };
            let path = path.to_string_lossy();
            let Some(inside) = path.strip_prefix(&prefix) else {
                continue;
            };
            if inside.is_empty() || has_hidden_part(inside) || inside.ends_with(SAVING_SUFFIX) {
                continue;
            }
            if is_link(&located.dir.join(inside)) || file.mode() == FileMode::Link {
                continue;
            }
            changed.insert(inside.to_owned());
        }
    }
    let changed: Vec<String> = changed.into_iter().collect();
    Ok(GitStatus {
        clean: changed.is_empty(),
        changed,
    })
}

/// A folder of a tree being built: files by name, and folders.
#[derive(Default)]
struct TreeNode {
    files: BTreeMap<String, (Oid, i32)>,
    folders: BTreeMap<String, Self>,
}

impl TreeNode {
    fn insert(&mut self, relative: &str, oid: Oid, mode: i32) {
        match relative.split_once('/') {
            Some((folder, rest)) => self
                .folders
                .entry(folder.to_owned())
                .or_default()
                .insert(rest, oid, mode),
            None => {
                self.files.insert(relative.to_owned(), (oid, mode));
            }
        }
    }

    /// Writes the tree, or none for a folder holding no file: git keeps no empty trees.
    fn write(&self, repo: &Repository) -> Result<Option<Oid>, GitError> {
        let mut builder = repo.treebuilder(None)?;
        for (name, (oid, mode)) in &self.files {
            builder.insert(name, *oid, *mode)?;
        }
        for (name, folder) in &self.folders {
            if let Some(oid) = folder.write(repo)? {
                builder.insert(name, oid, i32::from(FileMode::Tree))?;
            }
        }
        if builder.is_empty() {
            return Ok(None);
        }
        Ok(Some(builder.write()?))
    }
}

/// The hidden entries of the folder in `base`, which the person keeps and every commit carries
/// over as they are.
fn hidden_entries(
    repo: &Repository,
    base: Option<&Tree<'_>>,
    relative: &str,
) -> Result<TreeNode, GitError> {
    let mut node = TreeNode::default();
    let Some(folder) = base.and_then(|tree| subtree_id(tree, relative)) else {
        return Ok(node);
    };
    let folder = repo.find_tree(folder)?;
    folder.walk(TreeWalkMode::PreOrder, |root, entry| {
        if entry.kind() == Some(ObjectType::Tree) {
            return TreeWalkResult::Ok;
        }
        let path = format!("{root}{}", entry.name().unwrap_or_default());
        if has_hidden_part(&path) {
            node.insert(&path, entry.id(), entry.filemode());
        }
        TreeWalkResult::Ok
    })?;
    Ok(node)
}

/// `base` with the tree at `parts` set to `folder`, or removed for none; none when the result is
/// empty, which only a folder below the root may be.
fn replace_subtree(
    repo: &Repository,
    base: Option<&Tree<'_>>,
    parts: &[&str],
    folder: Option<Oid>,
) -> Result<Option<Oid>, GitError> {
    let Some((name, rest)) = parts.split_first() else {
        return Ok(folder);
    };
    let mut builder = repo.treebuilder(base)?;
    let child = if rest.is_empty() {
        folder
    } else {
        let inner = match builder.get(name)? {
            Some(entry) if entry.kind() == Some(ObjectType::Tree) => {
                Some(repo.find_tree(entry.id())?)
            }
            _ => None,
        };
        replace_subtree(repo, inner.as_ref(), rest, folder)?
    };
    match child {
        Some(oid) => {
            builder.insert(name, oid, i32::from(FileMode::Tree))?;
        }
        None => {
            if builder.get(name)?.is_some() {
                builder.remove(name)?;
            }
        }
    }
    if builder.is_empty() {
        return Ok(None);
    }
    Ok(Some(builder.write()?))
}

/// The root tree for a commit: `base` with the folder replaced, empty if nothing is left.
fn root_tree(
    repo: &Repository,
    base: Option<&Tree<'_>>,
    relative: &str,
    folder: Option<Oid>,
) -> Result<Oid, GitError> {
    let parts: Vec<&str> = relative.split('/').collect();
    match replace_subtree(repo, base, &parts, folder)? {
        Some(oid) => Ok(oid),
        None => Ok(repo.treebuilder(None)?.write()?),
    }
}

fn signature(
    repo: &Repository,
    author: Option<GitSignature>,
) -> Result<Signature<'static>, GitError> {
    let author = match author {
        Some(author) => author,
        None => config_signature(&repo.config()?).ok_or(GitError::NoIdentity)?,
    };
    if author.name.trim().is_empty() || author.email.trim().is_empty() {
        return Err(GitError::NoIdentity);
    }
    Ok(Signature::now(author.name.trim(), author.email.trim())?)
}

fn summary_of(message: &str) -> String {
    message.lines().next().unwrap_or_default().trim().to_owned()
}

/// Refuses to commit where git would not want it: a detached HEAD, or an operation in progress.
pub fn check_committable(repo: &Repository) -> Result<(), GitError> {
    if repo.head_detached()? {
        return Err(GitError::Detached);
    }
    match repo.state() {
        RepositoryState::Clean => Ok(()),
        other => Err(GitError::InProgress(state_name(other).to_owned())),
    }
}

/// Commits the folder as it is on disk on HEAD's branch: HEAD's tree with only the folder
/// replaced, and only the folder's index entries updated, so whatever the person staged elsewhere
/// stays staged. A folder already as HEAD has it makes no commit.
pub fn commit(
    located: &Located,
    message: &str,
    author: Option<GitSignature>,
) -> Result<GitCommitResult, GitError> {
    commit_folder(located, None, message, author)
}

/// Forevector: commits a folder just moved on disk from `from`, its old path in the repository,
/// as one change: the folder added where it is now, with the hidden entries it had, and its old
/// path removed from the tree and the index (Home's Rename).
pub fn commit_moved(
    located: &Located,
    from: &str,
    message: &str,
    author: Option<GitSignature>,
) -> Result<GitCommitResult, GitError> {
    commit_folder(located, Some(from), message, author)
}

fn commit_folder(
    located: &Located,
    moved_from: Option<&str>,
    message: &str,
    author: Option<GitSignature>,
) -> Result<GitCommitResult, GitError> {
    let repo = &located.repo;
    check_committable(repo)?;
    let signature = signature(repo, author)?;
    let base = head_tree(repo)?;
    let parent = match repo.head() {
        Ok(head) => Some(head.peel_to_commit()?),
        Err(error) if error.code() == ErrorCode::UnbornBranch => None,
        Err(error) => return Err(error.into()),
    };

    // The folder's files go into the index through git's own filters, as `git add` puts them;
    // the folder's other entries there go, except hidden ones.
    let files = folder::list_files(&located.dir)?;
    let prefix = format!("{}/", located.relative);
    let listed: BTreeSet<String> = files
        .iter()
        .map(|file| format!("{prefix}{}", file.relative))
        .collect();
    let mut index = repo.index()?;
    let old_prefix = moved_from.map(|from| format!("{from}/"));
    let stale: Vec<PathBuf> = index
        .iter()
        .filter_map(|entry| {
            let path = String::from_utf8_lossy(&entry.path).into_owned();
            // Forevector: a moved folder's old entries all go.
            if old_prefix.as_ref().is_some_and(|old| path.starts_with(old)) {
                return Some(PathBuf::from(path));
            }
            let inside = path.strip_prefix(&prefix)?;
            (!has_hidden_part(inside) && !listed.contains(&path)).then(|| PathBuf::from(path))
        })
        .collect();
    for path in &stale {
        index.remove_path(path)?;
    }
    // Forevector: a moved folder's hidden entries move with it, as they did on disk, in the tree
    // and in the index.
    if let Some(old) = &old_prefix {
        for path in &stale {
            let Some(inside) = path
                .to_str()
                .and_then(|path| path.strip_prefix(old.as_str()))
            else {
                continue;
            };
            if has_hidden_part(inside) && located.dir.join(inside).is_file() {
                index.add_path(Path::new(&format!("{prefix}{inside}")))?;
            }
        }
    }
    let hidden_at = moved_from.unwrap_or(&located.relative);
    let mut tree = hidden_entries(repo, base.as_ref(), hidden_at)?;
    for file in &files {
        if file.len > MAX_FILE_BYTES {
            return Err(GitError::TooLarge {
                path: file.relative.clone(),
                limit_mb: MAX_FILE_BYTES / MB,
            });
        }
        let path = format!("{prefix}{}", file.relative);
        index.add_path(Path::new(&path))?;
        let entry = index
            .get_path(Path::new(&path), 0)
            .ok_or_else(|| GitError::Git(format!("{path} did not reach the index")))?;
        tree.insert(
            &file.relative,
            entry.id,
            i32::try_from(entry.mode).unwrap_or(0o100_644),
        );
    }

    let folder_tree = tree.write(repo)?;
    let before = base
        .as_ref()
        .and_then(|tree| subtree_id(tree, &located.relative));
    if folder_tree == before {
        index.write()?;
        return Ok(GitCommitResult {
            oid: None,
            summary: summary_of(message),
            skipped: true,
        });
    }
    let mut root = repo.find_tree(root_tree(
        repo,
        base.as_ref(),
        &located.relative,
        folder_tree,
    )?)?;
    if let Some(from) = moved_from {
        root = repo.find_tree(root_tree(repo, Some(&root), from, None)?)?;
    }
    let parents: Vec<&git2::Commit<'_>> = parent.iter().collect();
    let oid = repo.commit(
        Some("HEAD"),
        &signature,
        &signature,
        message,
        &root,
        &parents,
    )?;
    index.write().map_err(|error| {
        GitError::Git(format!(
            "committed {oid}, but the index was not updated: {}",
            error.message()
        ))
    })?;
    Ok(GitCommitResult {
        oid: Some(oid.to_string()),
        summary: summary_of(message),
        skipped: false,
    })
}

/// Commits `files` as the folder on `ref_name`, one of Tomadora's own branches, without touching
/// the working folder, the index or HEAD: the branch's tip's tree (HEAD's for a new branch) with
/// only the folder replaced, its parent that tip.
pub fn commit_on_ref(
    located: &Located,
    ref_name: &str,
    files: Vec<GitFileIn>,
    message: &str,
    author: Option<GitSignature>,
) -> Result<GitCommitResult, GitError> {
    let repo = &located.repo;
    let own = OWN_REF_PREFIXES
        .iter()
        .any(|prefix| ref_name.len() > prefix.len() && ref_name.starts_with(prefix));
    if !own || !git2::Reference::is_valid_name(ref_name) {
        return Err(GitError::BadRef(ref_name.to_owned()));
    }
    if head_branch_ref(repo).as_deref() == Some(ref_name) {
        return Err(GitError::CheckedOutRef(ref_name.to_owned()));
    }
    let decoded = folder::decode(&files)?;
    let signature = signature(repo, author)?;
    let tip = match repo.find_reference(ref_name) {
        Ok(reference) => Some(reference.peel_to_commit()?),
        Err(error) if error.code() == ErrorCode::NotFound => match repo.head() {
            Ok(head) => Some(head.peel_to_commit()?),
            Err(error) if error.code() == ErrorCode::UnbornBranch => None,
            Err(error) => return Err(error.into()),
        },
        Err(error) => return Err(error.into()),
    };
    let base = tip.as_ref().map(git2::Commit::tree).transpose()?;
    let mut tree = hidden_entries(repo, base.as_ref(), &located.relative)?;
    for file in &decoded {
        let oid = repo.blob(&file.bytes)?;
        tree.insert(file.relative, oid, i32::from(FileMode::Blob));
    }
    let folder_tree = tree.write(repo)?;
    let before = base
        .as_ref()
        .and_then(|tree| subtree_id(tree, &located.relative));
    if folder_tree == before {
        return Ok(GitCommitResult {
            oid: None,
            summary: summary_of(message),
            skipped: true,
        });
    }
    let root = repo.find_tree(root_tree(
        repo,
        base.as_ref(),
        &located.relative,
        folder_tree,
    )?)?;
    let parents: Vec<&git2::Commit<'_>> = tip.iter().collect();
    let oid = repo.commit(
        Some(ref_name),
        &signature,
        &signature,
        message,
        &root,
        &parents,
    )?;
    Ok(GitCommitResult {
        oid: Some(oid.to_string()),
        summary: summary_of(message),
        skipped: false,
    })
}

fn lossy(bytes: Option<&[u8]>) -> String {
    bytes
        .map(|bytes| String::from_utf8_lossy(bytes).into_owned())
        .unwrap_or_default()
}

/// The newest `limit` commits on HEAD's first-parent line that changed the folder.
pub fn log(located: &Located, limit: u32) -> Result<Vec<GitLogEntry>, GitError> {
    let repo = &located.repo;
    let mut entries = Vec::new();
    if limit == 0 || is_unborn(repo) {
        return Ok(entries);
    }
    let mut walk = repo.revwalk()?;
    walk.push_head()?;
    walk.simplify_first_parent()?;
    for oid in walk.take(MAX_LOG_SCAN) {
        let commit = repo.find_commit(oid?)?;
        let here = subtree_id(&commit.tree()?, &located.relative);
        let before = match commit.parent(0) {
            Ok(parent) => subtree_id(&parent.tree()?, &located.relative),
            Err(_) => None,
        };
        if here == before {
            continue;
        }
        let author = commit.author();
        entries.push(GitLogEntry {
            oid: commit.id().to_string(),
            summary: lossy(commit.summary_bytes()),
            body: lossy(commit.body_bytes()),
            author: lossy(Some(author.name_bytes())),
            email: lossy(Some(author.email_bytes())),
            time: author.when().seconds(),
        });
        if entries.len() >= limit as usize {
            break;
        }
    }
    Ok(entries)
}

/// The folder's files at `rev`, as git stores them: hidden names and links left out.
pub fn read_tree(located: &Located, rev: &str) -> Result<Vec<GitFileOut>, GitError> {
    let repo = &located.repo;
    let tree = repo
        .revparse_single(rev)
        .and_then(|object| object.peel_to_tree())
        .map_err(|_| GitError::Revision(rev.to_owned()))?;
    let folder = subtree_id(&tree, &located.relative)
        .ok_or_else(|| GitError::NotAtRevision(rev.to_owned()))?;
    let folder = repo.find_tree(folder)?;
    let mut blobs = Vec::new();
    folder.walk(TreeWalkMode::PreOrder, |root, entry| {
        let path = format!("{root}{}", entry.name().unwrap_or_default());
        let regular = matches!(entry.filemode(), 0o100_644 | 0o100_755);
        if entry.kind() == Some(ObjectType::Blob) && regular && !has_hidden_part(&path) {
            blobs.push((path, entry.id()));
        }
        TreeWalkResult::Ok
    })?;
    blobs.sort();
    let mut total = 0u64;
    let mut files = Vec::with_capacity(blobs.len());
    for (path, oid) in blobs {
        let blob = repo.find_blob(oid)?;
        let size = blob.size() as u64;
        if size > MAX_FILE_BYTES {
            return Err(GitError::TooLarge {
                path,
                limit_mb: MAX_FILE_BYTES / MB,
            });
        }
        total += size;
        if total > MAX_FOLDER_BYTES {
            return Err(GitError::FolderTooLarge(MAX_FOLDER_BYTES / MB));
        }
        files.push(GitFileOut {
            path,
            base64: base64::engine::general_purpose::STANDARD.encode(blob.content()),
        });
    }
    Ok(files)
}
