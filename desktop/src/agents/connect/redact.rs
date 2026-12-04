//! Forevector: the settings file as the preview may show it. Other servers' environment and
//! headers, any value whose name looks like a key, token, secret, or password, flags and
//! `NAME=value` arguments of that kind, and links that carry a password or such a query value are
//! masked here, in the app, so the editor never receives them. Tomadora's own entry holds none and
//! stays as it is. The file itself is written from the real text, never from this one.

use std::ops::Range;

use toml::de::{DeArray, DeTable, DeValue};
use toml::Spanned;

use super::merge::{array_elements, is_blank, object_members, skip_space, value_end};
use super::SERVER_NAME;

/// What stands in for a hidden value.
pub const MASK: &str = "••••••";

/// Names whose value is a secret, matched anywhere in the name and in any case.
const SECRET_WORDS: [&str; 8] = [
    "token",
    "key",
    "secret",
    "password",
    "passwd",
    "auth",
    "credential",
    "cookie",
];

/// Tables whose every value is hidden: a server's environment and its request headers.
const HIDDEN_TABLES: [&str; 4] = ["env", "headers", "http_headers", "env_http_headers"];

/// A text with its secrets masked, and how many values were masked.
#[derive(Debug, PartialEq, Eq)]
pub struct Redacted {
    pub text: String,
    pub hidden: usize,
}

fn secret_name(name: &str) -> bool {
    let name = name.to_lowercase();
    SECRET_WORDS.iter().any(|word| name.contains(word))
}

/// The value under this name is hidden whole.
fn hidden_name(name: &str) -> bool {
    HIDDEN_TABLES
        .iter()
        .any(|table| table.eq_ignore_ascii_case(name))
        || secret_name(name)
}

/// `NAME=value` with a secret name, such as `API_TOKEN=x` or `--api-key=x`.
fn secret_assignment(value: &str) -> bool {
    value
        .split_once('=')
        .is_some_and(|(name, _)| secret_name(name))
}

/// A flag whose next argument is a secret, such as `--api-key`.
fn secret_flag(value: &str) -> bool {
    value.starts_with('-') && !value.contains('=') && secret_name(value)
}

/// A link with a password in it, or a query value with a secret name.
fn secret_link(value: &str) -> bool {
    let Some((_, rest)) = value.split_once("://") else {
        return false;
    };
    let authority = rest.find(['/', '?', '#']).map_or(rest, |end| &rest[..end]);
    if authority.contains('@') {
        return true;
    }
    rest.split_once('?').is_some_and(|(_, query)| {
        query.split(['&', '#', ';']).any(|pair| {
            pair.split_once('=')
                .is_some_and(|(name, _)| secret_name(name))
        })
    })
}

/// A string value the walk hides on sight, wherever it is.
fn secret_value(value: &str) -> bool {
    secret_link(value)
}

/// Replaces each span with the mask, keeping a TOML literal string in single quotes.
fn apply(text: &str, mut spans: Vec<Range<usize>>) -> Option<Redacted> {
    spans.sort_by_key(|span| span.start);
    spans.dedup();
    let mut masked = String::with_capacity(text.len());
    let mut at = 0;
    for span in &spans {
        if span.start < at {
            return None;
        }
        masked.push_str(text.get(at..span.start)?);
        let quote = if text.get(span.clone())?.starts_with('\'') {
            '\''
        } else {
            '"'
        };
        masked.push(quote);
        masked.push_str(MASK);
        masked.push(quote);
        at = span.end;
    }
    masked.push_str(text.get(at..)?);
    Some(Redacted {
        text: masked,
        hidden: spans.len(),
    })
}

// JSON

fn json_mask_all(text: &str, start: usize, spans: &mut Vec<Range<usize>>) -> Option<()> {
    match text.as_bytes().get(start)? {
        b'{' => {
            for member in object_members(text, start)?.0 {
                json_mask_all(text, member.value_start, spans)?;
            }
        }
        b'[' => {
            for (element, _) in array_elements(text, start) {
                json_mask_all(text, element, spans)?;
            }
        }
        _ => spans.push(start..value_end(text, start)),
    }
    Some(())
}

fn json_string_at(text: &str, start: usize) -> Option<String> {
    if text.as_bytes().get(start) != Some(&b'"') {
        return None;
    }
    serde_json::from_str(text.get(start..value_end(text, start))?).ok()
}

fn json_args(
    text: &str,
    open: usize,
    path: &[String],
    spans: &mut Vec<Range<usize>>,
) -> Option<()> {
    let mut after_flag = false;
    for (start, end) in array_elements(text, open) {
        let Some(value) = json_string_at(text, start) else {
            after_flag = false;
            json_value(text, start, path, spans)?;
            continue;
        };
        if after_flag || secret_assignment(&value) || secret_value(&value) {
            spans.push(start..end);
        }
        after_flag = secret_flag(&value);
    }
    Some(())
}

fn json_value(
    text: &str,
    start: usize,
    path: &[String],
    spans: &mut Vec<Range<usize>>,
) -> Option<()> {
    match text.as_bytes().get(start)? {
        b'{' => {
            for member in object_members(text, start)?.0 {
                let ours = path.len() == 1 && path[0] == "mcpServers" && member.key == SERVER_NAME;
                if ours {
                    continue;
                }
                if hidden_name(&member.key) {
                    json_mask_all(text, member.value_start, spans)?;
                    continue;
                }
                let inner = [path, std::slice::from_ref(&member.key)].concat();
                if member.key == "args" && text.as_bytes().get(member.value_start) == Some(&b'[') {
                    json_args(text, member.value_start, &inner, spans)?;
                } else {
                    json_value(text, member.value_start, &inner, spans)?;
                }
            }
        }
        b'[' => {
            for (element, _) in array_elements(text, start) {
                json_value(text, element, path, spans)?;
            }
        }
        b'"' if json_string_at(text, start).is_some_and(|value| secret_value(&value)) => {
            spans.push(start..value_end(text, start));
        }
        _ => {}
    }
    Some(())
}

/// Claude Desktop's settings with their secrets masked; None when the text is not a JSON object.
pub fn redact_json(text: &str) -> Option<Redacted> {
    if is_blank(text) {
        return Some(Redacted {
            text: text.to_owned(),
            hidden: 0,
        });
    }
    serde_json::from_str::<serde_json::Value>(text)
        .ok()
        .filter(serde_json::Value::is_object)?;
    let mut spans = Vec::new();
    json_value(text, skip_space(text, 0), &[], &mut spans)?;
    apply(text, spans)
}

// TOML

fn toml_mask_all(value: &Spanned<DeValue<'_>>, spans: &mut Vec<Range<usize>>) {
    match value.get_ref() {
        DeValue::Table(table) => {
            for (_, inner) in table.iter() {
                toml_mask_all(inner, spans);
            }
        }
        DeValue::Array(items) => {
            for item in items {
                toml_mask_all(item, spans);
            }
        }
        _ => spans.push(value.span()),
    }
}

fn toml_args(items: &DeArray<'_>, path: &[&str], spans: &mut Vec<Range<usize>>) {
    let mut after_flag = false;
    for item in items {
        let DeValue::String(value) = item.get_ref() else {
            after_flag = false;
            toml_value(item, path, spans);
            continue;
        };
        if after_flag || secret_assignment(value) || secret_value(value) {
            spans.push(item.span());
        }
        after_flag = secret_flag(value);
    }
}

fn toml_table(table: &DeTable<'_>, path: &[&str], spans: &mut Vec<Range<usize>>) {
    for (key, value) in table.iter() {
        let key: &str = key.get_ref();
        if path == ["mcp_servers"] && key == SERVER_NAME {
            continue;
        }
        if hidden_name(key) {
            toml_mask_all(value, spans);
            continue;
        }
        let inner = [path, &[key]].concat();
        match value.get_ref() {
            DeValue::Array(items) if key == "args" => toml_args(items, &inner, spans),
            _ => toml_value(value, &inner, spans),
        }
    }
}

fn toml_value(value: &Spanned<DeValue<'_>>, path: &[&str], spans: &mut Vec<Range<usize>>) {
    match value.get_ref() {
        DeValue::Table(table) => toml_table(table, path, spans),
        DeValue::Array(items) => {
            for item in items {
                toml_value(item, path, spans);
            }
        }
        DeValue::String(text) if secret_value(text) => spans.push(value.span()),
        _ => {}
    }
}

/// Codex's settings with their secrets masked; None when the text is not valid TOML.
pub fn redact_toml(text: &str) -> Option<Redacted> {
    if is_blank(text) {
        return Some(Redacted {
            text: text.to_owned(),
            hidden: 0,
        });
    }
    let table = DeTable::parse(text).ok()?;
    let mut spans = Vec::new();
    toml_table(table.get_ref(), &[], &mut spans);
    apply(text, spans)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hides_other_servers_secrets_in_json() {
        let text = r#"{
  "apiKey": "sk-top",
  "globalShortcut": "Alt+Space",
  "mcpServers": {
    "github": {
      "command": "npx",
      "args": ["-y", "server-github", "--api-key", "sk-flag", "API_TOKEN=sk-assign", "--verbose"],
      "env": { "GITHUB_TOKEN": "ghp-env", "PORT": 8080, "NESTED": { "deep": "sk-deep" } }
    },
    "remote": {
      "url": "https://user:sk-userinfo@mcp.example/sse",
      "headers": { "Authorization": "Bearer sk-header" }
    },
    "query": { "url": "https://mcp.example/?access_token=sk-query&x=1" },
    "tomadora": { "command": "/Applications/Tomadora.app/Contents/MacOS/Tomadora", "args": ["mcp"] }
  }
}
"#;
        let redacted = redact_json(text).unwrap();
        for secret in [
            "sk-top",
            "sk-flag",
            "sk-assign",
            "ghp-env",
            "8080",
            "sk-deep",
            "sk-userinfo",
            "sk-header",
            "sk-query",
        ] {
            assert!(
                !redacted.text.contains(secret),
                "{secret} in\n{}",
                redacted.text
            );
        }
        assert_eq!(redacted.hidden, 9);
        // What is no secret stays, and the layout with it.
        for kept in [
            "Alt+Space",
            "\"--api-key\"",
            "\"--verbose\"",
            "server-github",
            "Tomadora",
        ] {
            assert!(redacted.text.contains(kept), "{kept}");
        }
        assert_eq!(redacted.text.lines().count(), text.lines().count());
        assert!(redacted.text.contains(r#""GITHUB_TOKEN": "••••••""#));
        assert!(redact_json("{ nope").is_none());
        assert!(redact_json("[1]").is_none());
        assert_eq!(redact_json("  \n").unwrap().text, "  \n");
    }

    #[test]
    fn hides_other_servers_secrets_in_toml() {
        let text = r#"model = "gpt-5"
api_key = "sk-top"
notes = """
multi
line"""

[model_providers.azure]
env_key = 'AZURE_KEY_NAME'

[mcp_servers.github]
command = "npx"
args = ["-y", "--token", "sk-flag", 'SECRET=sk-assign']
env = { GITHUB_TOKEN = "ghp-inline", RETRIES = 3 }
bearer_token_env_var = "sk-bearer"

[mcp_servers.github.env_http_headers]
X-Api = "sk-envheader"

[mcp_servers.remote]
url = "https://mcp.example/mcp"
http_headers = { Authorization = "Bearer sk-header" }

[mcp_servers.other.env]
PASSWORD = '''
sk-multiline'''

[mcp_servers.tomadora]
command = "/Applications/Tomadora.app/Contents/MacOS/Tomadora"
args = ["mcp"]
"#;
        let redacted = redact_toml(text).unwrap();
        for secret in [
            "sk-top",
            "AZURE_KEY_NAME",
            "sk-flag",
            "sk-assign",
            "ghp-inline",
            "= 3",
            "sk-bearer",
            "sk-envheader",
            "sk-header",
            "sk-multiline",
        ] {
            assert!(
                !redacted.text.contains(secret),
                "{secret} in\n{}",
                redacted.text
            );
        }
        assert_eq!(redacted.hidden, 10);
        assert!(redacted.text.contains("env_key = '••••••'"));
        assert!(redacted.text.contains("api_key = \"••••••\""));
        for kept in [
            "gpt-5",
            "multi\nline",
            "\"--token\"",
            "https://mcp.example/mcp",
            "args = [\"mcp\"]",
        ] {
            assert!(redacted.text.contains(kept), "{kept}");
        }
        // The masked text is still TOML.
        assert!(redacted.text.parse::<toml::Table>().is_ok());
        assert!(redact_toml("[broken").is_none());
        assert_eq!(redact_toml("").unwrap().hidden, 0);
    }

    #[test]
    fn hides_only_secret_looking_arguments() {
        assert!(secret_flag("--api-key"));
        assert!(!secret_flag("--api-key=x"));
        assert!(secret_assignment("--api-key=x"));
        assert!(!secret_assignment("PATH=/usr/bin"));
        assert!(secret_link("https://a:b@host/x"));
        assert!(secret_link("wss://host/x?token=y"));
        assert!(!secret_link("https://host/a@b"));
        assert!(!secret_link("https://host/x?page=2"));
    }
}
