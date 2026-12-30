use crate::util::{atomic_write, now_ms, sha256_hex_str, Res};
use regex::Regex;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;
use uuid::Uuid;

const FOLDER_DENIED: &str = "Select a dedicated sync subfolder, not a vault root or managed archive folder.";
const FORBIDDEN_MANAGED: &[&str] = &[
    "00 导航", "10 工作", "30 文档", "35 核心文档镜像",
    "40 对话", "45 Brain产物", "50 项目历程", "60 讨论与文献",
];

pub fn validate_sync_folder(dir: &Path) -> Res<()> {
    let meta = fs::symlink_metadata(dir).map_err(|_| FOLDER_DENIED.to_string())?;
    if meta.file_type().is_symlink() || !meta.is_dir() {
        return Err(FOLDER_DENIED.into());
    }
    if dir.join(".obsidian").exists() {
        return Err(FOLDER_DENIED.into());
    }
    // Check both OS path components and Windows backslash segments
    let raw = dir.to_string_lossy();
    for seg in raw.split(['/', '\\']) {
        if FORBIDDEN_MANAGED.contains(&seg) {
            return Err(FOLDER_DENIED.into());
        }
    }
    Ok(())
}

pub fn deterministic_filename(title: &str, id: &str, citekey: &str) -> String {
    let clean_cite: String = citekey
        .chars()
        .filter(|c| c.is_alphanumeric() || "_-.".contains(*c))
        .collect();
    if !clean_cite.is_empty() {
        return format!("@{clean_cite}.md");
    }
    let rx = Regex::new(r#"[/\\:*?"<>|#^\[\]]+"#).unwrap();
    let safe = rx.replace_all(title.trim(), "-");
    let trimmed = safe.trim_matches(|c| c == '.' || c == '-' || c == ' ');
    let stem: String = if trimmed.is_empty() {
        "note".to_string()
    } else {
        trimmed.chars().take(48).collect()
    };
    let short_id: String = id.chars().take(8).collect();
    format!("{stem}--{short_id}.md")
}

fn yaml_escape(v: &str) -> String {
    let cleaned = v.replace("\r\n", " ").replace('\n', " ");
    format!("\"{}\"", cleaned.replace('\\', "\\\\").replace('"', "\\\""))
}

pub fn render_markdown(item: &Value, is_card: bool) -> String {
    let mut lines = vec!["---".to_string()];
    if is_card {
        lines.push(format!("card_id: {}", yaml_escape(item.get("card_id").and_then(|v| v.as_str()).unwrap_or(""))));
        lines.push(format!("domain: {}", yaml_escape(item.get("domain").and_then(|v| v.as_str()).unwrap_or("research"))));
        lines.push(format!("card_type: {}", yaml_escape(item.get("card_type").and_then(|v| v.as_str()).unwrap_or("concept_card"))));
        lines.push(format!("status: {}", yaml_escape(item.get("status").and_then(|v| v.as_str()).unwrap_or("draft"))));
        lines.push(format!("verification_tier: {}", yaml_escape(item.get("verification_tier").and_then(|v| v.as_str()).unwrap_or("T2"))));
        lines.push(format!("formal_state_boundary: {}", yaml_escape(item.get("formal_state_boundary").and_then(|v| v.as_str()).unwrap_or("personal_working_note"))));
        lines.push(format!("title: {}", yaml_escape(item.get("title").and_then(|v| v.as_str()).unwrap_or(""))));
        lines.push(format!("updated_at: {}", yaml_escape(&item.get("updated_at").and_then(|v| v.as_i64()).unwrap_or_else(now_ms).to_string())));
        lines.push("---".to_string());
        let body = item.get("body_md").and_then(|v| v.as_str()).unwrap_or("").trim();
        return format!("{}\n\n{body}\n", lines.join("\n"));
    }
    lines.push(format!("confield_id: {}", yaml_escape(item.get("id").and_then(|v| v.as_str()).unwrap_or(""))));
    lines.push(format!("kind: {}", yaml_escape(item.get("kind").and_then(|v| v.as_str()).unwrap_or("note"))));
    lines.push(format!("title: {}", yaml_escape(item.get("title").and_then(|v| v.as_str()).unwrap_or(""))));
    if let Some(ck) = item.get("citekey").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
        lines.push(format!("citekey: {}", yaml_escape(ck)));
    }
    if let Some(zk) = item.get("zotero_key").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
        lines.push(format!("zotero_key: {}", yaml_escape(zk)));
    }
    if let Some(doi) = item.get("doi").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
        lines.push(format!("doi: {}", yaml_escape(doi)));
    }
    if let Some(tags) = item.get("tags").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
        let arr: Vec<String> = tags
            .split([',', '，', ';', '；'])
            .map(|t| t.trim())
            .filter(|t| !t.is_empty())
            .map(yaml_escape)
            .collect();
        lines.push(format!("tags: [{}]", arr.join(", ")));
    }
    lines.push(format!("updated_at: {}", yaml_escape(&item.get("updated").and_then(|v| v.as_i64()).unwrap_or_else(now_ms).to_string())));
    lines.push("---".to_string());
    let body = item.get("body").and_then(|v| v.as_str()).unwrap_or("").trim();
    format!("{}\n\n{body}\n", lines.join("\n"))
}

pub fn parse_frontmatter(text: &str) -> (HashMap<String, String>, String) {
    let lines: Vec<&str> = text.lines().collect();
    if lines.first().map(|l| l.trim()) != Some("---") {
        return (HashMap::new(), text.to_string());
    }
    let mut meta = HashMap::new();
    let mut end_idx = None;
    for (i, line) in lines.iter().enumerate().skip(1) {
        if line.trim() == "---" {
            end_idx = Some(i);
            break;
        }
        if let Some((k, v)) = line.split_once(':') {
            let key = k.trim();
            let mut val = v.trim().to_string();
            if val.starts_with('"') && val.ends_with('"') && val.len() >= 2 {
                val = val[1..val.len() - 1]
                    .replace("\\\"", "\"")
                    .replace("\\\\", "\\");
            }
            if !key.is_empty() {
                meta.insert(key.to_string(), val);
            }
        }
    }
    let Some(end) = end_idx else {
        return (HashMap::new(), text.to_string());
    };
    let body = lines[end + 1..].join("\n").trim().to_string();
    (meta, body)
}

pub fn extract_wiki_links(text: &str) -> Vec<String> {
    let rx = Regex::new(r"\[\[([A-Za-z0-9_-]+)(?:\|[^\]]+)?\]\]").unwrap();
    rx.captures_iter(text).map(|c| c[1].to_string()).collect()
}

pub fn sync_directory(
    dir: &Path,
    items: &[Value],
    bindings: &[Value],
    dry_run: bool,
) -> Res<Value> {
    validate_sync_folder(dir)?;
    let mut bind_by_key: HashMap<String, &Value> = HashMap::new();
    for b in bindings {
        if b.get("provider").and_then(|v| v.as_str()) == Some("obsidian") {
            if let Some(eid) = b.get("entry_id").and_then(|v| v.as_str()) {
                bind_by_key.insert(eid.to_string(), b);
            }
        }
    }
    let all_card_ids: HashSet<String> = items
        .iter()
        .filter_map(|it| it.get("card_id").and_then(|v| v.as_str()).map(String::from))
        .collect();
    let lib_name = dir
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("Obsidian")
        .to_string();

    let (mut pushed, mut pulled, mut unchanged) = (0usize, 0usize, 0usize);
    let mut conflicts = Vec::new();
    let mut updates_to_local = Vec::new();
    let mut updated_bindings = Vec::new();
    let mut broken_links = Vec::new();

    for item in items {
        let is_card = item.get("card_id").and_then(|v| v.as_str()).is_some();
        let id = item
            .get("card_id")
            .or_else(|| item.get("id"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if id.is_empty() {
            continue;
        }
        let title = item.get("title").and_then(|v| v.as_str()).unwrap_or("");
        let citekey = item.get("citekey").and_then(|v| v.as_str()).unwrap_or("");
        if is_card {
            let body = item.get("body_md").and_then(|v| v.as_str()).unwrap_or("");
            for target in extract_wiki_links(body) {
                if !all_card_ids.contains(&target) {
                    broken_links.push(json!({"card_id": id, "missing": target}));
                }
            }
        }
        let existing = bind_by_key.get(id).copied();
        let filename = existing
            .and_then(|b| b.get("remote_key").and_then(|v| v.as_str()))
            .filter(|s| !s.is_empty())
            .map(String::from)
            .unwrap_or_else(|| deterministic_filename(title, id, citekey));
        let file_path = dir.join(&filename);
        let rendered = render_markdown(item, is_card);
        let local_hash = sha256_hex_str(&rendered);
        let base_hash = existing
            .and_then(|b| b.get("base_hash").and_then(|v| v.as_str()))
            .unwrap_or("");
        let bind_id = existing
            .and_then(|b| b.get("id").and_then(|v| v.as_str()))
            .map(String::from)
            .unwrap_or_else(|| Uuid::new_v4().to_string());
        let file_text = fs::read_to_string(&file_path).ok();
        let file_hash = file_text.as_deref().map(sha256_hex_str).unwrap_or_default();
        let now = now_ms();

        if file_text.is_none() {
            if !dry_run {
                atomic_write(&file_path, rendered.as_bytes())?;
            }
            pushed += 1;
            updated_bindings.push(json!({
                "id": bind_id, "entry_id": id, "provider": "obsidian", "library_id": lib_name,
                "remote_key": filename, "citekey": citekey, "remote_version": 1,
                "local_hash": local_hash, "remote_hash": local_hash, "base_hash": local_hash,
                "sync_state": "synced", "synced_at": now
            }));
        } else if local_hash == file_hash {
            unchanged += 1;
            if base_hash != local_hash {
                updated_bindings.push(json!({
                    "id": bind_id, "entry_id": id, "provider": "obsidian", "library_id": lib_name,
                    "remote_key": filename, "citekey": citekey, "remote_version": 1,
                    "local_hash": local_hash, "remote_hash": file_hash, "base_hash": local_hash,
                    "sync_state": "synced", "synced_at": now
                }));
            }
        } else if file_hash == base_hash {
            if !dry_run {
                atomic_write(&file_path, rendered.as_bytes())?;
            }
            pushed += 1;
            updated_bindings.push(json!({
                "id": bind_id, "entry_id": id, "provider": "obsidian", "library_id": lib_name,
                "remote_key": filename, "citekey": citekey, "remote_version": 1,
                "local_hash": local_hash, "remote_hash": local_hash, "base_hash": local_hash,
                "sync_state": "synced", "synced_at": now
            }));
        } else if local_hash == base_hash {
            let (meta, body) = parse_frontmatter(file_text.as_deref().unwrap_or(""));
            pulled += 1;
            updates_to_local.push(json!({
                "id": id, "isCard": is_card, "filename": filename,
                "title": meta.get("title").map(|s| s.as_str()).unwrap_or(title),
                "body": body, "fileHash": file_hash
            }));
            updated_bindings.push(json!({
                "id": bind_id, "entry_id": id, "provider": "obsidian", "library_id": lib_name,
                "remote_key": filename, "citekey": citekey, "remote_version": 1,
                "local_hash": file_hash, "remote_hash": file_hash, "base_hash": file_hash,
                "sync_state": "synced", "synced_at": now
            }));
        } else {
            let (_, disk_body) = parse_frontmatter(file_text.as_deref().unwrap_or(""));
            let local_body = if is_card {
                item.get("body_md").and_then(|v| v.as_str()).unwrap_or("")
            } else {
                item.get("body").and_then(|v| v.as_str()).unwrap_or("")
            };
            conflicts.push(json!({
                "id": id, "isCard": is_card, "title": title, "filename": filename,
                "localBody": local_body, "diskBody": disk_body,
                "localHash": local_hash, "fileHash": file_hash
            }));
            updated_bindings.push(json!({
                "id": bind_id, "entry_id": id, "provider": "obsidian", "library_id": lib_name,
                "remote_key": filename, "citekey": citekey, "remote_version": 1,
                "local_hash": local_hash, "remote_hash": file_hash, "base_hash": base_hash,
                "sync_state": "conflict", "synced_at": now
            }));
        }
    }

    Ok(json!({
        "dir": dir.to_string_lossy(),
        "dryRun": dry_run,
        "pushed": pushed,
        "pulled": pulled,
        "unchanged": unchanged,
        "conflicts": conflicts,
        "updatesToLocal": updates_to_local,
        "updatedBindings": updated_bindings,
        "brokenLinks": broken_links
    }))
}
