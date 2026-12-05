//! What one-click connect writes into another app's MCP settings, as text. Each merge
//! puts Onnich's own server entry in and leaves the rest of the file as it was, byte for byte, so
//! the preview can show the exact change; `check_change` checks that again before the write.
//! Scanning stops only at ASCII delimiters, so every index it returns is on a character boundary.
//! An entry under one of the server's old names that is this app's own gives way to Onnich's, so the
//! file never holds the server twice.

use std::path::Path;

use serde::Serialize;

use super::{
    launcher_args, CODEX_APPROVE_KEY, OLD_EXECUTABLE_NAMES, OLD_SERVER_NAMES, SERVER_NAME,
};

/// The port the app's MCP server takes unless Settings moves it; `AUTOMATION_HTTP_PORT` in
/// `packages/core`.
const DEFAULT_PORT: u16 = 7600;

/// The server entry an MCP client starts: this app's own launcher (`Onnich mcp`).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ServerEntry {
    pub command: String,
    pub args: Vec<String>,
}

/// Why a file is left alone: it is not valid, or it holds Onnich in a form not safe to edit.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum MergeRefusal {
    Malformed,
    UnsafeForm,
}

pub type Merged = Result<String, MergeRefusal>;

// Entries of this app's own

/// The port `entry` starts the launcher for: its `--port`, else the default.
fn entry_port(entry: &ServerEntry) -> u16 {
    match entry.args.as_slice() {
        [_, flag, port] if flag == "--port" => port.parse().unwrap_or(DEFAULT_PORT),
        _ => DEFAULT_PORT,
    }
}

/// Whether `url` is the app's server on this machine, at `port`.
fn is_app_url(url: &str, port: u16) -> bool {
    url::Url::parse(url).is_ok_and(|url| {
        url.scheme() == "http"
            && matches!(url.host_str(), Some("127.0.0.1" | "localhost"))
            && url.port() == Some(port)
            && url.path().trim_end_matches('/') == "/mcp"
    })
}

/// Whether `command` starts this app's launcher: `launcher` itself, or this app's executable under
/// a name it had before (`OLD_EXECUTABLE_NAMES`), wherever it is. An entry an older build added
/// names a program an update renamed; a copy of the older app still installed reaches the same
/// server, through the same data folder.
fn is_launcher(command: &str, launcher: &str) -> bool {
    command == launcher
        || Path::new(command)
            .file_stem()
            .and_then(std::ffi::OsStr::to_str)
            .is_some_and(|stem| {
                OLD_EXECUTABLE_NAMES
                    .iter()
                    .any(|old| stem.eq_ignore_ascii_case(old))
            })
}

/// Whether a server entry, by its `command`, `args`, and `url`, is this app's own: the launcher
/// `entry` starts, or an older build's (`is_launcher`), or the app's server on this machine at the
/// port `entry` names.
fn is_this_app(
    command: Option<&str>,
    args: Option<&[&str]>,
    url: Option<&str>,
    entry: &ServerEntry,
) -> bool {
    match (command, url) {
        (Some(command), None) => {
            is_launcher(command, &entry.command) && args.is_some_and(launcher_args)
        }
        (None, Some(url)) => is_app_url(url, entry_port(entry)),
        _ => false,
    }
}

/// Whether a server entry in Claude Desktop's settings is this app's own.
pub fn json_is_this_app(server: &serde_json::Value, entry: &ServerEntry) -> bool {
    let text = |key: &str| server.get(key).and_then(serde_json::Value::as_str);
    let args: Option<Vec<&str>> = server
        .get("args")
        .and_then(serde_json::Value::as_array)
        .and_then(|args| args.iter().map(serde_json::Value::as_str).collect());
    server.is_object() && is_this_app(text("command"), args.as_deref(), text("url"), entry)
}

/// Whether a server table in Codex's settings is this app's own.
pub fn toml_is_this_app(server: &toml::Value, entry: &ServerEntry) -> bool {
    let text = |key: &str| server.get(key).and_then(toml::Value::as_str);
    let args: Option<Vec<&str>> = server
        .get("args")
        .and_then(toml::Value::as_array)
        .and_then(|args| args.iter().map(toml::Value::as_str).collect());
    server.is_table() && is_this_app(text("command"), args.as_deref(), text("url"), entry)
}

// JSON (Claude Desktop's claude_desktop_config.json)

/// A text JavaScript's `trim()` leaves empty.
pub fn is_blank(text: &str) -> bool {
    text.chars()
        .all(|char| char.is_whitespace() || char == '\u{feff}')
}

/// Where the JSON (or TOML basic) string starting at `start` ends, past its closing quote.
pub fn string_end(text: &str, start: usize) -> usize {
    let bytes = text.as_bytes();
    let mut index = start + 1;
    while index < bytes.len() {
        match bytes[index] {
            b'\\' => index += 2,
            b'"' => return index + 1,
            _ => index += 1,
        }
    }
    bytes.len()
}

pub fn skip_space(text: &str, start: usize) -> usize {
    let bytes = text.as_bytes();
    let mut index = start.min(bytes.len());
    while index < bytes.len() && bytes[index].is_ascii_whitespace() {
        index += 1;
    }
    index
}

/// Where the JSON value starting at `start` ends.
pub fn value_end(text: &str, start: usize) -> usize {
    let bytes = text.as_bytes();
    match bytes.get(start) {
        Some(b'"') => string_end(text, start),
        Some(b'{' | b'[') => {
            let mut depth = 0usize;
            let mut index = start;
            while index < bytes.len() {
                match bytes[index] {
                    b'"' => {
                        index = string_end(text, index);
                        continue;
                    }
                    b'{' | b'[' => depth += 1,
                    b'}' | b']' => {
                        depth = depth.saturating_sub(1);
                        if depth == 0 {
                            return index + 1;
                        }
                    }
                    _ => {}
                }
                index += 1;
            }
            bytes.len()
        }
        _ => {
            let mut index = start.min(bytes.len());
            while index < bytes.len()
                && !bytes[index].is_ascii_whitespace()
                && !matches!(bytes[index], b',' | b']' | b'}')
            {
                index += 1;
            }
            index
        }
    }
}

/// A member of a JSON object: its key, where it starts, and where its value is.
#[derive(Debug)]
pub struct JsonMember {
    pub key: String,
    pub start: usize,
    pub value_start: usize,
    pub value_end: usize,
}

/// The members of the JSON object whose `{` is at `open`, and where its `}` is.
pub fn object_members(text: &str, open: usize) -> Option<(Vec<JsonMember>, usize)> {
    let bytes = text.as_bytes();
    let mut members = Vec::new();
    let mut index = skip_space(text, open + 1);
    if bytes.get(index) == Some(&b'}') {
        return Some((members, index));
    }
    while index < bytes.len() {
        let key_end = string_end(text, index);
        let key = serde_json::from_str::<String>(text.get(index..key_end)?).ok()?;
        let value_start = skip_space(text, skip_space(text, key_end) + 1);
        let end = value_end(text, value_start);
        members.push(JsonMember {
            key,
            start: index,
            value_start,
            value_end: end,
        });
        index = skip_space(text, end);
        if bytes.get(index) != Some(&b',') {
            break;
        }
        index = skip_space(text, index + 1);
    }
    Some((members, index))
}

/// Where each element of the JSON array whose `[` is at `open` starts and ends.
pub fn array_elements(text: &str, open: usize) -> Vec<(usize, usize)> {
    let bytes = text.as_bytes();
    let mut elements = Vec::new();
    let mut index = skip_space(text, open + 1);
    if bytes.get(index) == Some(&b']') {
        return elements;
    }
    while index < bytes.len() {
        let end = value_end(text, index);
        elements.push((index, end));
        index = skip_space(text, end);
        if bytes.get(index) != Some(&b',') {
            break;
        }
        index = skip_space(text, index + 1);
    }
    elements
}

/// The spaces and tabs the line holding `position` starts with.
fn line_indent(text: &str, position: usize) -> &str {
    let before = text.get(..position).unwrap_or(text);
    let start = before.rfind('\n').map_or(0, |index| index + 1);
    let rest = &text[start..];
    let width = rest
        .bytes()
        .take_while(|byte| matches!(byte, b' ' | b'\t'))
        .count();
    &rest[..width]
}

/// The indent unit of a file: the first indent a line starts with, else two spaces.
fn indent_unit(text: &str) -> String {
    for line in text.split(['\n', '\r']) {
        let width = line
            .bytes()
            .take_while(|byte| matches!(byte, b' ' | b'\t'))
            .count();
        if width > 0
            && line[width..]
                .chars()
                .next()
                .is_some_and(|c| !c.is_whitespace())
        {
            return line[..width].to_owned();
        }
    }
    "  ".to_owned()
}

fn json_string(value: &str) -> String {
    serde_json::Value::from(value).to_string()
}

/// The entry as such files lay it out, its few arguments on one line, at `indent`.
fn json_entry(entry: &ServerEntry, indent: &str, unit: &str) -> String {
    let args = entry
        .args
        .iter()
        .map(|arg| json_string(arg))
        .collect::<Vec<_>>()
        .join(", ");
    format!(
        "{{\n{indent}{unit}\"command\": {},\n{indent}{unit}\"args\": [{args}]\n{indent}}}",
        json_string(&entry.command)
    )
}

/// Adds `"key": value` as the last member of the object whose `{` is at `open`.
fn add_member(
    text: &str,
    open: usize,
    key: &str,
    value: impl Fn(&str) -> String,
    unit: &str,
) -> Option<String> {
    let (members, close) = object_members(text, open)?;
    if let (Some(first), Some(last)) = (members.first(), members.last()) {
        let indent = line_indent(text, first.start);
        let member = format!(",\n{indent}{}: {}", json_string(key), value(indent));
        return Some(format!(
            "{}{member}{}",
            text.get(..last.value_end)?,
            text.get(last.value_end..)?
        ));
    }
    let outer = line_indent(text, open);
    let indent = format!("{outer}{unit}");
    let member = format!(
        "\n{indent}{}: {}\n{outer}",
        json_string(key),
        value(&indent)
    );
    Some(format!(
        "{}{member}{}",
        text.get(..open + 1)?,
        text.get(close..)?
    ))
}

/// `text` with each `(start, end, replacement)` made; the ranges do not overlap.
fn apply_edits(text: &str, mut edits: Vec<(usize, usize, String)>) -> Option<String> {
    edits.sort_by_key(|(start, ..)| std::cmp::Reverse(*start));
    let mut out = text.to_owned();
    for (start, end, replacement) in edits {
        out.get(start..end)?;
        out.replace_range(start..end, &replacement);
    }
    Some(out)
}

/// Where the member at `index` of an object's `members` goes out, with the comma between it and a
/// neighbour; None for an object's only member.
fn member_removal(members: &[JsonMember], index: usize) -> Option<(usize, usize, String)> {
    let member = members.get(index)?;
    match index.checked_sub(1).and_then(|before| members.get(before)) {
        Some(before) => Some((before.value_end, member.value_end, String::new())),
        None => Some((member.start, members.get(1)?.start, String::new())),
    }
}

/// Claude Desktop's settings with `mcpServers.onnich` set to `entry`: put in place of an entry
/// of that name, else in place of this app's entry under an old name, else added after the other
/// servers; a missing or empty file becomes a new one.
pub fn merge_claude_desktop(old: Option<&str>, entry: &ServerEntry) -> Merged {
    let Some(old) = old.filter(|text| !is_blank(text)) else {
        return Ok(format!(
            "{{\n  \"mcpServers\": {{\n    \"{SERVER_NAME}\": {}\n  }}\n}}\n",
            json_entry(entry, "    ", "  ")
        ));
    };
    let parsed =
        serde_json::from_str::<serde_json::Value>(old).map_err(|_| MergeRefusal::Malformed)?;
    let root_object = parsed.as_object().ok_or(MergeRefusal::Malformed)?;
    if root_object
        .get("mcpServers")
        .is_some_and(|servers| !servers.is_object())
    {
        return Err(MergeRefusal::UnsafeForm);
    }
    let unit = indent_unit(old);
    let root = skip_space(old, 0);
    let (members, _) = object_members(old, root).ok_or(MergeRefusal::Malformed)?;
    let merged = match members.iter().rfind(|member| member.key == "mcpServers") {
        None => {
            let servers = |indent: &str| {
                let inner = format!("{indent}{unit}");
                format!(
                    "{{\n{inner}\"{SERVER_NAME}\": {}\n{indent}}}",
                    json_entry(entry, &inner, &unit)
                )
            };
            add_member(old, root, "mcpServers", servers, &unit)
        }
        Some(servers) => {
            let (inner, _) =
                object_members(old, servers.value_start).ok_or(MergeRefusal::Malformed)?;
            // This app's entry under the first of the old names that holds one.
            let earlier = OLD_SERVER_NAMES.iter().find_map(|old| {
                inner
                    .iter()
                    .rposition(|member| member.key == *old)
                    .filter(|_| {
                        root_object
                            .get("mcpServers")
                            .and_then(|servers| servers.get(*old))
                            .is_some_and(|server| json_is_this_app(server, entry))
                    })
            });
            match (
                inner.iter().rposition(|member| member.key == SERVER_NAME),
                earlier,
            ) {
                (Some(ours), earlier) => {
                    let ours = &inner[ours];
                    let value = json_entry(entry, line_indent(old, ours.start), &unit);
                    let mut edits = vec![(ours.value_start, ours.value_end, value)];
                    edits.extend(earlier.and_then(|index| member_removal(&inner, index)));
                    apply_edits(old, edits)
                }
                (None, Some(earlier)) => {
                    let earlier = &inner[earlier];
                    let value = json_entry(entry, line_indent(old, earlier.start), &unit);
                    let member = format!("{}: {value}", json_string(SERVER_NAME));
                    apply_edits(old, vec![(earlier.start, earlier.value_end, member)])
                }
                (None, None) => add_member(
                    old,
                    servers.value_start,
                    SERVER_NAME,
                    |indent| json_entry(entry, indent, &unit),
                    &unit,
                ),
            }
        }
    };
    merged.ok_or(MergeRefusal::Malformed)
}

// TOML (Codex's config.toml)

enum TomlLine {
    Header {
        path: Option<Vec<String>>,
        array: bool,
    },
    Key {
        path: Option<Vec<String>>,
    },
    /// A line inside a value that spans lines: a multi-line string, array, or inline table.
    Continuation,
    /// Blank, or only a comment.
    Blank,
}

#[derive(Clone, Copy, Default)]
struct ValueScan {
    /// The delimiter of the multi-line string the line ends inside.
    open: Option<&'static [u8]>,
    /// How many arrays and inline tables the line ends inside.
    depth: usize,
}

fn find_bytes(haystack: &[u8], needle: &[u8], from: usize) -> Option<usize> {
    haystack
        .get(from..)?
        .windows(needle.len())
        .position(|window| window == needle)
        .map(|at| from + at)
}

/// Follows a value's text to see whether it goes on to the next line.
fn scan_value(text: &str, scan: ValueScan) -> ValueScan {
    let bytes = text.as_bytes();
    let ValueScan {
        mut open,
        mut depth,
    } = scan;
    let mut index = 0;
    while index < bytes.len() {
        if let Some(delimiter) = open {
            match find_bytes(bytes, delimiter, index) {
                None => return ValueScan { open, depth },
                Some(close) => {
                    index = close + 3;
                    open = None;
                    continue;
                }
            }
        }
        let rest = &bytes[index..];
        if rest.first() == Some(&b'#') {
            break;
        }
        if rest.starts_with(b"\"\"\"") {
            open = Some(b"\"\"\"");
            index += 3;
            continue;
        }
        if rest.starts_with(b"'''") {
            open = Some(b"'''");
            index += 3;
            continue;
        }
        match bytes[index] {
            b'"' => {
                index = string_end(text, index);
                continue;
            }
            b'\'' => {
                index = find_bytes(bytes, b"'", index + 1).map_or(bytes.len(), |at| at + 1);
                continue;
            }
            b'[' | b'{' => depth += 1,
            b']' | b'}' => depth = depth.saturating_sub(1),
            _ => {}
        }
        index += 1;
    }
    ValueScan { open, depth }
}

/// Where `char` first stands outside a quoted part of `text`.
fn index_outside_quotes(text: &str, char: u8) -> Option<usize> {
    let bytes = text.as_bytes();
    let mut index = 0;
    while index < bytes.len() {
        match bytes[index] {
            current if current == char => return Some(index),
            b'"' => index = string_end(text, index),
            b'\'' => {
                index = find_bytes(bytes, b"'", index + 1).map_or(bytes.len(), |at| at + 1);
            }
            _ => index += 1,
        }
    }
    None
}

/// A dotted key's parts (`mcp_servers."onnich"` is `mcp_servers`, `onnich`); None if odd.
pub fn toml_key_path(text: &str) -> Option<Vec<String>> {
    let mut parts = Vec::new();
    let mut rest = text.trim();
    while !rest.is_empty() {
        let part;
        if rest.starts_with('"') {
            let end = string_end(rest, 0);
            part = serde_json::from_str::<String>(rest.get(..end)?).ok()?;
            rest = &rest[end..];
        } else if let Some(quoted) = rest.strip_prefix('\'') {
            let end = quoted.find('\'')?;
            part = quoted[..end].to_owned();
            rest = &quoted[end + 1..];
        } else {
            let width = rest
                .bytes()
                .take_while(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-'))
                .count();
            if width == 0 {
                return None;
            }
            part = rest[..width].to_owned();
            rest = &rest[width..];
        }
        parts.push(part);
        rest = rest.trim_start();
        if rest.is_empty() {
            break;
        }
        rest = rest.strip_prefix('.')?.trim_start();
    }
    (!parts.is_empty()).then_some(parts)
}

/// Each line of a TOML file, by what it is.
fn toml_lines(lines: &[&str]) -> Vec<TomlLine> {
    let mut scan = ValueScan::default();
    let mut kinds = Vec::with_capacity(lines.len());
    for line in lines {
        if scan.open.is_some() || scan.depth > 0 {
            scan = scan_value(line, scan);
            kinds.push(TomlLine::Continuation);
            continue;
        }
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            kinds.push(TomlLine::Blank);
            continue;
        }
        if trimmed.starts_with('[') {
            let array = trimmed.starts_with("[[");
            let width = if array { 2 } else { 1 };
            let inner = &trimmed[width..];
            let path = index_outside_quotes(inner, b']').and_then(|close| {
                let after = inner.get(close + width..).unwrap_or("").trim();
                if after.is_empty() || after.starts_with('#') {
                    toml_key_path(&inner[..close])
                } else {
                    None
                }
            });
            kinds.push(TomlLine::Header { path, array });
            continue;
        }
        let Some(equals) = index_outside_quotes(line, b'=') else {
            kinds.push(TomlLine::Key { path: None });
            continue;
        };
        scan = scan_value(&line[equals + 1..], ValueScan::default());
        kinds.push(TomlLine::Key {
            path: toml_key_path(&line[..equals]),
        });
    }
    kinds
}

fn starts_with(path: &[String], prefix: &[&str]) -> bool {
    path.len() >= prefix.len() && path.iter().zip(prefix).all(|(part, want)| part == want)
}

/// A TOML basic string: JSON's escapes are TOML's, with DEL escaped too.
fn toml_string(value: &str) -> String {
    json_string(value).replace('\u{7f}', "\\u007F")
}

/// Onnich's table for Codex, with its tools approved for Codex when `approve`.
pub fn codex_table(entry: &ServerEntry, approve: bool) -> Vec<String> {
    let args = entry
        .args
        .iter()
        .map(|arg| toml_string(arg))
        .collect::<Vec<_>>()
        .join(", ");
    let mut table = vec![
        format!("[mcp_servers.{SERVER_NAME}]"),
        format!("command = {}", toml_string(&entry.command)),
        format!("args = [{args}]"),
    ];
    if approve {
        table.push(format!("{CODEX_APPROVE_KEY} = \"approve\""));
    }
    table
}

#[derive(Debug)]
struct LineRange {
    start: usize,
    end: usize,
}

/// Where the scan for the tables of the server `name` is: the table it is in, and the ranges
/// found so far.
struct TableScan {
    name: &'static str,
    table: Vec<String>,
    in_ours: bool,
    ours: Vec<LineRange>,
}

impl TableScan {
    /// The line at `index` still belongs to the table of ours the scan is in.
    fn extend_ours(&mut self, index: usize) {
        if let (true, Some(last)) = (self.in_ours, self.ours.last_mut()) {
            last.end = index;
        }
    }

    fn header(&mut self, path: Vec<String>, array: bool, index: usize) -> Result<(), MergeRefusal> {
        let names_servers = path.first().is_some_and(|first| first == "mcp_servers")
            && (path.len() == 1 || path[1] == self.name);
        if array && names_servers {
            return Err(MergeRefusal::UnsafeForm);
        }
        let is_ours = !array && starts_with(&path, &["mcp_servers", self.name]);
        self.table = path;
        // A subtable of ours right after it, such as its `env`, goes with it.
        if is_ours && self.in_ours {
            self.extend_ours(index);
        } else if is_ours {
            self.ours.push(LineRange {
                start: index,
                end: index,
            });
        }
        self.in_ours = is_ours;
        Ok(())
    }

    fn line(&mut self, line: TomlLine, index: usize) -> Result<(), MergeRefusal> {
        match line {
            TomlLine::Header { path, array } => {
                self.header(path.ok_or(MergeRefusal::Malformed)?, array, index)
            }
            TomlLine::Key { path } => {
                let path = path.ok_or(MergeRefusal::Malformed)?;
                if self.in_ours {
                    self.extend_ours(index);
                    return Ok(());
                }
                let full = [self.table.clone(), path].concat();
                let named =
                    starts_with(&full, &["mcp_servers", self.name]) || full == ["mcp_servers"];
                if named {
                    Err(MergeRefusal::UnsafeForm)
                } else {
                    Ok(())
                }
            }
            TomlLine::Continuation => {
                self.extend_ours(index);
                Ok(())
            }
            TomlLine::Blank => Ok(()),
        }
    }
}

/// The lines of `[mcp_servers.<name>]` and its own subtables, or why the file is left alone: it
/// names the server some other way (dotted keys, an inline table, an array of tables), or does
/// not parse.
fn tables_named(lines: &[&str], name: &'static str) -> Result<Vec<LineRange>, MergeRefusal> {
    let mut scan = TableScan {
        name,
        table: Vec::new(),
        in_ours: false,
        ours: Vec::new(),
    };
    for (index, line) in toml_lines(lines).into_iter().enumerate() {
        scan.line(line, index)?;
    }
    Ok(scan.ours)
}

/// The lines of this app's table under the first of the server's old names that holds one, in
/// table form; none when the file holds another server by that name, or names it in a form not
/// safe to edit.
fn earlier_tables(old: Option<&str>, lines: &[&str], entry: &ServerEntry) -> Vec<LineRange> {
    let config = old.and_then(|text| text.parse::<toml::Table>().ok());
    let name = OLD_SERVER_NAMES.into_iter().find(|name| {
        config
            .as_ref()
            .and_then(|config| config.get("mcp_servers")?.get(*name))
            .is_some_and(|server| toml_is_this_app(server, entry))
    });
    name.and_then(|name| tables_named(lines, name).ok())
        .unwrap_or_default()
}

/// Blank lines that would stand doubled once the tables at `ranges` go: the one after each, when
/// the line before it is blank too or it starts the file.
fn doubled_blanks(lines: &[&str], ranges: &[&LineRange]) -> Vec<usize> {
    let blank = |index: usize| lines.get(index).is_some_and(|line| line.trim().is_empty());
    ranges
        .iter()
        .filter(|range| blank(range.end + 1) && (range.start == 0 || blank(range.start - 1)))
        .map(|range| range.end + 1)
        .collect()
}

/// The lines of `text` as JavaScript's `split(/\r?\n/)` gives them.
fn split_lines(text: &str) -> Vec<&str> {
    text.split('\n')
        .map(|line| line.strip_suffix('\r').unwrap_or(line))
        .collect()
}

/// Codex's settings with `[mcp_servers.onnich]` set to `entry`: put in place of that table and
/// its own subtables, else in place of this app's table under the old name, else added at the
/// end. A file that names the server some other way, with dotted keys or an inline table, is
/// refused rather than guessed at.
pub fn merge_codex(old: Option<&str>, entry: &ServerEntry, approve: bool) -> Merged {
    let eol = if old.is_some_and(|text| text.contains("\r\n")) {
        "\r\n"
    } else {
        "\n"
    };
    let lines = match old {
        None | Some("") => Vec::new(),
        Some(text) => split_lines(text),
    };
    let ours = tables_named(&lines, SERVER_NAME)?;
    let earlier = earlier_tables(old, &lines, entry);
    let block = codex_table(entry, approve);
    if let Some(at) = ours.first().or(earlier.first()).map(|range| range.start) {
        let gone: Vec<&LineRange> = earlier
            .iter()
            .filter(|range| !(range.start..=range.end).contains(&at))
            .collect();
        let blanks = doubled_blanks(&lines, &gone);
        let mut kept = Vec::with_capacity(lines.len() + block.len());
        for (index, line) in lines.iter().enumerate() {
            if index == at {
                kept.extend(block.iter().cloned());
            } else if !ours
                .iter()
                .chain(&earlier)
                .any(|range| index >= range.start && index <= range.end)
                && !blanks.contains(&index)
            {
                kept.push((*line).to_owned());
            }
        }
        return Ok(kept.join(eol));
    }
    let mut kept: Vec<String> = lines.iter().map(|line| (*line).to_owned()).collect();
    while kept.last().is_some_and(|line| line.trim().is_empty()) {
        kept.pop();
    }
    if !kept.is_empty() {
        kept.push(String::new());
    }
    kept.extend(block);
    kept.push(String::new());
    Ok(kept.join(eol))
}

#[cfg(test)]
mod tests {
    use super::*;

    const APP: &str = "/Applications/Onnich.app/Contents/MacOS/Onnich";

    fn entry(args: &[&str]) -> ServerEntry {
        ServerEntry {
            command: APP.to_owned(),
            args: args.iter().map(|arg| (*arg).to_owned()).collect(),
        }
    }

    fn json(text: &str) -> serde_json::Value {
        serde_json::from_str(text).unwrap()
    }

    #[test]
    fn claude_desktop_a_missing_or_empty_file_becomes_one_with_only_the_server() {
        for old in [None, Some(""), Some("  \n")] {
            let file = merge_claude_desktop(old, &entry(&["mcp"])).unwrap();
            assert_eq!(
                json(&file),
                serde_json::json!({ "mcpServers": { "onnich": { "command": APP, "args": ["mcp"] } } })
            );
            assert!(file.contains("      \"args\": [\"mcp\"]\n"));
            assert!(file.ends_with("}\n"));
        }
    }

    #[test]
    fn claude_desktop_keeps_every_other_setting_and_server_byte_for_byte() {
        let old = [
            "{",
            "    \"globalShortcut\": \"Alt+Space\",",
            "    \"mcpServers\": {",
            "        \"github\": { \"command\": \"npx\", \"args\": [\"-y\", \"server-github\"], \"env\": { \"TOKEN\": \"x\" } }",
            "    }",
            "}",
            "",
        ]
        .join("\n");
        let file = merge_claude_desktop(Some(&old), &entry(&["mcp"])).unwrap();
        let parsed = json(&file);
        assert_eq!(parsed["globalShortcut"], "Alt+Space");
        assert_eq!(parsed["mcpServers"]["github"]["env"]["TOKEN"], "x");
        assert_eq!(parsed["mcpServers"]["onnich"]["command"], APP);
        let head = old[..old.find("    }").unwrap()].trim_end();
        assert!(file.starts_with(head));
        assert!(file.contains(&format!(
            "        \"onnich\": {{\n            \"command\": \"{APP}\","
        )));
    }

    #[test]
    fn claude_desktop_adds_the_server_list_to_a_file_without_one() {
        let merged =
            merge_claude_desktop(Some("{\n  \"theme\": \"dark\"\n}\n"), &entry(&["mcp"])).unwrap();
        assert_eq!(
            json(&merged),
            serde_json::json!({ "theme": "dark", "mcpServers": { "onnich": { "command": APP, "args": ["mcp"] } } })
        );
        assert_eq!(
            merged,
            format!("{{\n  \"theme\": \"dark\",\n  \"mcpServers\": {{\n    \"onnich\": {{\n      \"command\": \"{APP}\",\n      \"args\": [\"mcp\"]\n    }}\n  }}\n}}\n")
        );
        assert!(merge_claude_desktop(Some("{}"), &entry(&["mcp"]))
            .unwrap()
            .contains("\"onnich\""));
        assert_eq!(
            json(&merge_claude_desktop(Some("{\"mcpServers\": {}}"), &entry(&["mcp"])).unwrap()),
            serde_json::json!({ "mcpServers": { "onnich": { "command": APP, "args": ["mcp"] } } })
        );
    }

    #[test]
    fn claude_desktop_replaces_an_earlier_entry_in_place() {
        let old = "{\n  \"mcpServers\": {\n    \"onnich\": { \"command\": \"/old/Onnich\", \"args\": [\"mcp\"] },\n    \"other\": { \"command\": \"x\" }\n  }\n}\n";
        let ported = entry(&["mcp", "--port", "7640"]);
        let merged = merge_claude_desktop(Some(old), &ported).unwrap();
        let parsed = json(&merged);
        let keys: Vec<_> = parsed["mcpServers"]
            .as_object()
            .unwrap()
            .keys()
            .cloned()
            .collect();
        assert_eq!(keys.len(), 2);
        assert!(merged.find("\"onnich\"").unwrap() < merged.find("\"other\"").unwrap());
        assert_eq!(
            parsed["mcpServers"]["onnich"]["args"],
            serde_json::json!(["mcp", "--port", "7640"])
        );
        assert!(!merged.contains("/old/Onnich"));
        // Running it again changes nothing.
        assert_eq!(
            merge_claude_desktop(Some(&merged), &ported).unwrap(),
            merged
        );
    }

    #[test]
    fn claude_desktop_leaves_a_file_it_cannot_read_alone() {
        let ours = entry(&["mcp"]);
        assert_eq!(
            merge_claude_desktop(Some("{ \"mcpServers\": "), &ours),
            Err(MergeRefusal::Malformed)
        );
        assert_eq!(
            merge_claude_desktop(Some("[1, 2]"), &ours),
            Err(MergeRefusal::Malformed)
        );
        assert_eq!(
            merge_claude_desktop(Some("{\"mcpServers\": []}"), &ours),
            Err(MergeRefusal::UnsafeForm)
        );
        assert_eq!(
            merge_claude_desktop(Some("{\"mcpServers\": null}"), &ours),
            Err(MergeRefusal::UnsafeForm)
        );
    }

    const CODEX_OLD: &str = "# My Codex settings\nmodel = \"gpt-5\"\ninstructions = \"\"\"\n[not a table]\n\"\"\"\n\n[mcp_servers.figma]\ncommand = \"npx\"\nargs = [\n  [\"nested\"],\n  \"x\"\n]\n";

    #[test]
    fn codex_a_missing_file_becomes_one_with_only_the_table() {
        let file = merge_codex(None, &entry(&["mcp"]), false).unwrap();
        assert_eq!(
            file,
            format!("[mcp_servers.onnich]\ncommand = \"{APP}\"\nargs = [\"mcp\"]\n")
        );
        let parsed: toml::Table = file.parse().unwrap();
        assert_eq!(
            parsed["mcp_servers"]["onnich"]["command"].as_str(),
            Some(APP)
        );
    }

    #[test]
    fn codex_appends_the_table_and_keeps_the_rest_of_the_file() {
        let file = merge_codex(Some(CODEX_OLD), &entry(&["mcp"]), false).unwrap();
        assert!(file.starts_with(CODEX_OLD.trim_end()));
        let parsed: toml::Table = file.parse().unwrap();
        assert_eq!(parsed["instructions"].as_str(), Some("[not a table]\n"));
        assert_eq!(
            parsed["mcp_servers"]["figma"]["command"].as_str(),
            Some("npx")
        );
        assert_eq!(
            parsed["mcp_servers"]["onnich"]["args"][0].as_str(),
            Some("mcp")
        );
        assert_eq!(parsed["model"].as_str(), Some("gpt-5"));
    }

    #[test]
    fn codex_approves_its_tools_only_when_asked() {
        let asked = merge_codex(None, &entry(&["mcp"]), false).unwrap();
        let approved = merge_codex(None, &entry(&["mcp"]), true).unwrap();
        assert!(!asked.contains(CODEX_APPROVE_KEY));
        let parsed: toml::Table = approved.parse().unwrap();
        assert_eq!(
            parsed["mcp_servers"]["onnich"][CODEX_APPROVE_KEY].as_str(),
            Some("approve")
        );
        // Switching it off again takes the line out.
        assert_eq!(
            merge_codex(Some(&approved), &entry(&["mcp"]), false).unwrap(),
            asked
        );
    }

    #[test]
    fn codex_replaces_an_earlier_table_and_its_subtables_in_place() {
        let old = "model = \"o3\"\n\n[mcp_servers.onnich]\ncommand = \"/old/Onnich\"\nargs = [\"mcp\"]\n\n[mcp_servers.onnich.env]\nA = \"b\"\n\n# The design tool\n[mcp_servers.figma]\ncommand = \"npx\"\n";
        let merged = merge_codex(Some(old), &entry(&["mcp"]), true).unwrap();
        assert_eq!(
            merged,
            format!("model = \"o3\"\n\n[mcp_servers.onnich]\ncommand = \"{APP}\"\nargs = [\"mcp\"]\ndefault_tools_approval_mode = \"approve\"\n\n# The design tool\n[mcp_servers.figma]\ncommand = \"npx\"\n")
        );
        assert_eq!(
            merge_codex(Some(&merged), &entry(&["mcp"]), true).unwrap(),
            merged
        );
    }

    #[test]
    fn claude_desktop_moves_this_apps_entry_off_the_old_name_in_place() {
        let old = format!("{{\n  \"mcpServers\": {{\n    \"open-pencil\": {{ \"command\": \"{APP}\", \"args\": [\"mcp\"] }},\n    \"other\": {{ \"command\": \"x\" }}\n  }}\n}}\n");
        let merged = merge_claude_desktop(Some(&old), &entry(&["mcp"])).unwrap();
        assert_eq!(
            merged,
            format!("{{\n  \"mcpServers\": {{\n    \"onnich\": {{\n      \"command\": \"{APP}\",\n      \"args\": [\"mcp\"]\n    }},\n    \"other\": {{ \"command\": \"x\" }}\n  }}\n}}\n")
        );
        assert_eq!(
            merge_claude_desktop(Some(&merged), &entry(&["mcp"])).unwrap(),
            merged
        );
    }

    #[test]
    fn claude_desktop_drops_this_apps_old_entry_beside_the_current_one() {
        for (first, second) in [("open-pencil", "onnich"), ("onnich", "open-pencil")] {
            let old = format!("{{\n  \"mcpServers\": {{\n    \"{first}\": {{ \"command\": \"{APP}\", \"args\": [\"mcp\"] }},\n    \"{second}\": {{ \"command\": \"{APP}\", \"args\": [\"mcp\"] }},\n    \"other\": {{ \"command\": \"x\" }}\n  }}\n}}\n");
            let merged = json(&merge_claude_desktop(Some(&old), &entry(&["mcp"])).unwrap());
            let mut names: Vec<_> = merged["mcpServers"].as_object().unwrap().keys().collect();
            names.sort();
            assert_eq!(names, ["onnich", "other"], "{old}");
        }
    }

    #[test]
    fn claude_desktop_leaves_another_server_under_the_old_name_alone() {
        for other in [
            r#"{ "command": "npx", "args": ["-y", "@acme/design-mcp"] }"#,
            r#"{ "command": "/Applications/Elsewhere.app/Contents/MacOS/Elsewhere", "args": ["mcp"] }"#,
            r#"{ "command": "/Applications/Onnich.app/Contents/MacOS/Onnich", "args": ["serve"] }"#,
            r#"{ "url": "https://tools.example.com/mcp" }"#,
            r#"{ "url": "http://127.0.0.1:7700/mcp" }"#,
        ] {
            let old = format!("{{\n  \"mcpServers\": {{\n    \"open-pencil\": {other}\n  }}\n}}\n");
            let merged = json(&merge_claude_desktop(Some(&old), &entry(&["mcp"])).unwrap());
            assert_eq!(merged["mcpServers"]["open-pencil"], json(other), "{other}");
            assert_eq!(merged["mcpServers"]["onnich"]["command"], APP);
        }
    }

    #[test]
    fn codex_moves_this_apps_table_off_the_old_name_in_place() {
        let old = "model = \"o3\"\n\n[mcp_servers.\"open-pencil\"]\nurl = \"http://127.0.0.1:7640/mcp\"\n\n[mcp_servers.open-pencil.env]\nA = \"b\"\n\n[mcp_servers.figma]\ncommand = \"npx\"\n";
        let ported = entry(&["mcp", "--port", "7640"]);
        let merged = merge_codex(Some(old), &ported, false).unwrap();
        assert_eq!(
            merged,
            format!("model = \"o3\"\n\n[mcp_servers.onnich]\ncommand = \"{APP}\"\nargs = [\"mcp\", \"--port\", \"7640\"]\n\n[mcp_servers.figma]\ncommand = \"npx\"\n")
        );
        assert_eq!(merge_codex(Some(&merged), &ported, false).unwrap(), merged);
    }

    #[test]
    fn codex_drops_this_apps_old_table_beside_the_current_one() {
        let old = format!("model = \"o3\"\n\n[mcp_servers.onnich]\ncommand = \"{APP}\"\nargs = [\"mcp\"]\n\n[mcp_servers.open-pencil]\ncommand = \"{APP}\"\nargs = [\"mcp\"]\n\n[mcp_servers.figma]\ncommand = \"npx\"\n");
        let merged = merge_codex(Some(&old), &entry(&["mcp"]), false).unwrap();
        assert_eq!(
            merged,
            format!("model = \"o3\"\n\n[mcp_servers.onnich]\ncommand = \"{APP}\"\nargs = [\"mcp\"]\n\n[mcp_servers.figma]\ncommand = \"npx\"\n")
        );
    }

    #[test]
    fn codex_leaves_another_server_under_the_old_name_alone() {
        for (old, why) in [
            ("[mcp_servers.open-pencil]\ncommand = \"npx\"\nargs = [\"-y\", \"@acme/design-mcp\"]\n", "another program"),
            ("[mcp_servers.open-pencil]\nurl = \"http://127.0.0.1:7700/mcp\"\n", "another port"),
            ("[mcp_servers.open-pencil]\nurl = \"https://tools.example.com/mcp\"\n", "another machine"),
            ("mcp_servers.open-pencil.url = \"http://127.0.0.1:7600/mcp\"\n", "a form not safe to edit"),
        ] {
            let merged = merge_codex(Some(old), &entry(&["mcp"]), false).unwrap();
            assert!(merged.starts_with(old), "{why}");
            assert!(merged.contains("[mcp_servers.onnich]"), "{why}");
        }
    }

    #[test]
    fn codex_keeps_windows_line_endings_and_quotes_a_windows_path() {
        let windows = ServerEntry {
            command: "C:\\Program Files\\Onnich\\Onnich.exe".to_owned(),
            args: vec!["mcp".to_owned()],
        };
        let merged = merge_codex(Some("model = \"o3\"\r\n"), &windows, false).unwrap();
        assert_eq!(
            merged,
            "model = \"o3\"\r\n\r\n[mcp_servers.onnich]\r\ncommand = \"C:\\\\Program Files\\\\Onnich\\\\Onnich.exe\"\r\nargs = [\"mcp\"]\r\n"
        );
        let parsed: toml::Table = merged.parse().unwrap();
        assert_eq!(
            parsed["mcp_servers"]["onnich"]["command"].as_str(),
            Some(windows.command.as_str())
        );
    }

    #[test]
    fn codex_refuses_onnich_named_in_a_form_it_cannot_edit_safely() {
        let ours = entry(&["mcp"]);
        for old in [
            "mcp_servers.onnich.command = \"x\"\n",
            "[mcp_servers]\nonnich = { command = \"x\" }\n",
            "[mcp_servers]\nonnich.command = \"x\"\n",
            "mcp_servers = { other = { command = \"x\" } }\n",
            "[[mcp_servers]]\nname = \"x\"\n",
        ] {
            assert_eq!(
                merge_codex(Some(old), &ours, false),
                Err(MergeRefusal::UnsafeForm),
                "{old}"
            );
        }
        assert_eq!(
            merge_codex(Some("[mcp_servers.\n"), &ours, false),
            Err(MergeRefusal::Malformed)
        );
        // Other servers named as an inline table under the servers table are fine.
        assert!(merge_codex(
            Some("[mcp_servers]\nother = { command = \"x\" }\n"),
            &ours,
            false
        )
        .is_ok());
        // Text that is not valid UTF-8 escapes does not trip the scanner.
        assert!(merge_codex(Some("a = \"\\é\"\nb = '''\né'''\n"), &ours, false).is_ok());
    }

    #[test]
    fn reads_dotted_keys_the_way_toml_does() {
        assert_eq!(
            toml_key_path("mcp_servers . \"onnich\""),
            Some(vec!["mcp_servers".to_owned(), "onnich".to_owned()])
        );
        assert_eq!(
            toml_key_path("'a.b'.c"),
            Some(vec!["a.b".to_owned(), "c".to_owned()])
        );
        assert_eq!(toml_key_path("a..b"), None);
    }
}
