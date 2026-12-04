//! Forevector: the change one-click connect shows before it writes, line by line, with a little
//! unchanged context around each change and the rest counted. Lines are compared with their line
//! breaks, so a last line that gains one shows as changed.

use serde::Serialize;

/// A row of the preview, as the editor draws it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum DiffRow {
    Same {
        text: String,
    },
    Add {
        text: String,
    },
    Remove {
        text: String,
    },
    /// Unchanged lines left out between the changes.
    Gap {
        count: usize,
    },
}

/// Unchanged lines kept around each change.
const CONTEXT: usize = 3;
/// Above this many cells the middle shows as removed and added whole instead of matched.
const MAX_CELLS: usize = 4_000_000;

/// The line without its line break.
fn line_text(line: &str) -> String {
    match line.strip_suffix('\n') {
        Some(line) => line.strip_suffix('\r').unwrap_or(line).to_owned(),
        None => line.to_owned(),
    }
}

enum Run<'a> {
    Same(Vec<&'a str>),
    Change {
        removed: Vec<&'a str>,
        added: Vec<&'a str>,
    },
}

impl<'a> Run<'a> {
    fn push_same(runs: &mut Vec<Self>, line: &'a str) {
        match runs.last_mut() {
            Some(Run::Same(lines)) => lines.push(line),
            _ => runs.push(Run::Same(vec![line])),
        }
    }

    fn push_change(runs: &mut Vec<Self>, line: &'a str, added: bool) {
        if !matches!(runs.last(), Some(Run::Change { .. })) {
            runs.push(Run::Change {
                removed: Vec::new(),
                added: Vec::new(),
            });
        }
        if let Some(Run::Change {
            removed,
            added: adds,
        }) = runs.last_mut()
        {
            if added {
                adds.push(line);
            } else {
                removed.push(line);
            }
        }
    }
}

/// The lines of the middle that differ, matched by their longest common run of lines.
fn match_middle<'a>(runs: &mut Vec<Run<'a>>, old: &[&'a str], new: &[&'a str]) {
    let (rows, columns) = (old.len(), new.len());
    if rows == 0 || columns == 0 || (rows + 1).saturating_mul(columns + 1) > MAX_CELLS {
        for line in old {
            Run::push_change(runs, line, false);
        }
        for line in new {
            Run::push_change(runs, line, true);
        }
        return;
    }
    let width = columns + 1;
    // common[i * width + j]: the longest common run of old[i..] and new[j..].
    let mut common = vec![0u32; (rows + 1) * width];
    for i in (0..rows).rev() {
        for j in (0..columns).rev() {
            common[i * width + j] = if old[i] == new[j] {
                common[(i + 1) * width + j + 1] + 1
            } else {
                common[(i + 1) * width + j].max(common[i * width + j + 1])
            };
        }
    }
    let (mut i, mut j) = (0, 0);
    while i < rows && j < columns {
        if old[i] == new[j] {
            Run::push_same(runs, old[i]);
            i += 1;
            j += 1;
        } else if common[(i + 1) * width + j] > common[i * width + j + 1] {
            Run::push_change(runs, old[i], false);
            i += 1;
        } else {
            // On a tie the added line goes first, as the editor's diff did, so an unchanged line
            // matches the earliest of its twins.
            Run::push_change(runs, new[j], true);
            j += 1;
        }
    }
    for line in &old[i..] {
        Run::push_change(runs, line, false);
    }
    for line in &new[j..] {
        Run::push_change(runs, line, true);
    }
}

/// The change from `before` to `after`, removed lines before added ones in each change.
pub fn config_diff(before: Option<&str>, after: &str) -> Vec<DiffRow> {
    let old: Vec<&str> = before.unwrap_or("").split_inclusive('\n').collect();
    let new: Vec<&str> = after.split_inclusive('\n').collect();
    let prefix = old.iter().zip(&new).take_while(|(a, b)| a == b).count();
    // The common end is matched with the rest, which keeps the earliest of equal lines as the
    // unchanged one, as the editor's diff did; only a file too long for that is cut there first.
    let room = old.len().min(new.len()) - prefix;
    let fits = (old.len() - prefix + 1).saturating_mul(new.len() - prefix + 1) <= MAX_CELLS;
    let suffix = if fits {
        0
    } else {
        old.iter()
            .rev()
            .zip(new.iter().rev())
            .take(room)
            .take_while(|(a, b)| a == b)
            .count()
    };

    let mut runs = Vec::new();
    for line in &old[..prefix] {
        Run::push_same(&mut runs, line);
    }
    match_middle(
        &mut runs,
        &old[prefix..old.len() - suffix],
        &new[prefix..new.len() - suffix],
    );
    for line in &old[old.len() - suffix..] {
        Run::push_same(&mut runs, line);
    }

    let last = runs.len().saturating_sub(1);
    let mut rows = Vec::new();
    for (index, run) in runs.into_iter().enumerate() {
        match run {
            Run::Change { removed, added } => {
                rows.extend(removed.into_iter().map(|line| DiffRow::Remove {
                    text: line_text(line),
                }));
                rows.extend(added.into_iter().map(|line| DiffRow::Add {
                    text: line_text(line),
                }));
            }
            Run::Same(lines) => {
                let head = if index == 0 { 0 } else { CONTEXT };
                let tail = if index == last { 0 } else { CONTEXT };
                let same = |line: &&str| DiffRow::Same {
                    text: line_text(line),
                };
                if lines.len() <= head + tail + 1 {
                    rows.extend(lines.iter().map(same));
                    continue;
                }
                rows.extend(lines[..head].iter().map(same));
                rows.push(DiffRow::Gap {
                    count: lines.len() - head - tail,
                });
                rows.extend(lines[lines.len() - tail..].iter().map(same));
            }
        }
    }
    rows
}

#[cfg(test)]
mod tests {
    use super::*;

    fn add(text: &str) -> DiffRow {
        DiffRow::Add {
            text: text.to_owned(),
        }
    }

    #[test]
    fn shows_added_lines_with_a_little_context_and_counts_the_rest() {
        let before: String = (0..20).map(|index| format!("line {index}\n")).collect();
        let after = before.replace("line 10\n", "line 10\nnew line\n");
        let rows = config_diff(Some(&before), &after);
        assert_eq!(rows[0], DiffRow::Gap { count: 8 });
        let added: Vec<_> = rows
            .iter()
            .filter(|row| matches!(row, DiffRow::Add { .. }))
            .collect();
        assert_eq!(added, [&add("new line")]);
        assert_eq!(rows.last(), Some(&DiffRow::Gap { count: 6 }));
        assert_eq!(config_diff(None, "a\nb\n"), [add("a"), add("b")]);
    }

    #[test]
    fn puts_removed_lines_before_added_ones() {
        let rows = config_diff(Some("a\nb\nc\n"), "a\nB\nc\nd");
        assert_eq!(
            rows,
            [
                DiffRow::Same { text: "a".into() },
                DiffRow::Remove { text: "b".into() },
                add("B"),
                DiffRow::Same { text: "c".into() },
                add("d"),
            ]
        );
        // A last line that gains a line break is a changed line, shown without it.
        let rows = config_diff(Some("a\nb"), "a\nb\nc\n");
        assert_eq!(
            rows,
            [
                DiffRow::Same { text: "a".into() },
                DiffRow::Remove { text: "b".into() },
                add("b"),
                add("c"),
            ]
        );
        assert_eq!(
            config_diff(Some("x\r\n"), "x\r\n"),
            [DiffRow::Same { text: "x".into() }]
        );
        assert_eq!(config_diff(Some(""), ""), []);
    }

    #[test]
    fn serializes_rows_the_way_the_editor_reads_them() {
        let rows = vec![add("a"), DiffRow::Gap { count: 2 }];
        assert_eq!(
            serde_json::to_string(&rows).unwrap(),
            r#"[{"kind":"add","text":"a"},{"kind":"gap","count":2}]"#
        );
    }
}
