use crate::store::LibraryStore;
use crate::transfer::PreparedTransfer;
use crate::util::{
    asset_path, atomic_write, canonical_json, ensure_private_dir, is_valid_uuid,
    set_private_file_perms, sha256_b64_file, Res,
};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub const INVALID_COPY: &str = "The backup is incomplete, changed or incompatible. No workspace was replaced.";
pub const MISSING_COPY: &str = "A required attachment is missing or changed. Keep the originals and check your backup.";
pub const DB_FILE: &str = "ConField.sqlite";
pub const STAMP_FILE: &str = "ConField-backup.json";

fn safe_regular_file(p: &Path) -> Res<()> {
    let meta = fs::symlink_metadata(p).map_err(|_| INVALID_COPY.to_string())?;
    if meta.file_type().is_symlink() || !meta.is_file() {
        return Err(INVALID_COPY.into());
    }
    Ok(())
}

fn read_json_file(p: &Path) -> Res<Value> {
    safe_regular_file(p)?;
    let meta = fs::metadata(p).map_err(|_| INVALID_COPY.to_string())?;
    if meta.len() >= 48_000_000 {
        return Err(INVALID_COPY.into());
    }
    let text = fs::read_to_string(p).map_err(|_| INVALID_COPY.to_string())?;
    serde_json::from_str(&text).map_err(|_| INVALID_COPY.to_string())
}

pub fn live_files(raw: &str) -> Res<HashMap<String, String>> {
    let obj: Value = serde_json::from_str(raw).map_err(|_| INVALID_COPY.to_string())?;
    if obj.get("schema").and_then(|v| v.as_str()) != Some("confield16")
        || !obj.get("courses").map(|v| v.is_array()).unwrap_or(false)
    {
        return Err(INVALID_COPY.into());
    }
    let entries = obj.get("entries").and_then(|v| v.as_array()).ok_or_else(|| INVALID_COPY.to_string())?;
    let projects = obj.get("projects").and_then(|v| v.as_array()).ok_or_else(|| INVALID_COPY.to_string())?;
    let mut files = HashMap::new();
    for (rows, field) in [(entries, "files"), (projects, "items")] {
        for row in rows {
            let owner = row.get("id").and_then(|v| v.as_str()).filter(|s| is_valid_uuid(s)).ok_or_else(|| INVALID_COPY.to_string())?;
            let list = row.get(field).and_then(|v| v.as_array()).ok_or_else(|| INVALID_COPY.to_string())?;
            for item in list {
                let key = item.get("id").and_then(|v| v.as_str()).ok_or_else(|| INVALID_COPY.to_string())?;
                if field == "items" && is_valid_uuid(key) && item.get("digest").is_none() && item.get("text").and_then(|v| v.as_str()).is_some() {
                    continue;
                }
                if item.get("storage_mode").and_then(|v| v.as_str()) == Some("external_zotero") {
                    continue;
                }
                let digest = item
                    .get("digest")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                    .ok_or_else(|| MISSING_COPY.to_string())?;
                files.insert(format!("Sources/{owner}/{key}"), digest.to_string());
            }
        }
    }
    Ok(files)
}

fn external_files(raw: &str) -> Vec<Value> {
    let Ok(obj) = serde_json::from_str::<Value>(raw) else {
        return Vec::new();
    };
    let Some(entries) = obj.get("entries").and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for row in entries {
        let Some(owner) = row.get("id").and_then(|v| v.as_str()) else { continue };
        let Some(list) = row.get("files").and_then(|v| v.as_array()) else { continue };
        for item in list {
            if item.get("storage_mode").and_then(|v| v.as_str()) == Some("external_zotero") {
                out.push(json!({
                    "entry": owner,
                    "id": item.get("id").and_then(|v| v.as_str()).unwrap_or(""),
                    "name": item.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                    "zotero_key": item.get("zotero_key").and_then(|v| v.as_str()).unwrap_or("")
                }));
            }
        }
    }
    out
}

fn source_path(root: &Path, key: &str) -> Res<PathBuf> {
    let parts: Vec<&str> = key.split('/').collect();
    if parts.len() != 3 || parts[0] != "Sources" || !is_valid_uuid(parts[1]) {
        return Err(INVALID_COPY.into());
    }
    asset_path(parts[2], &root.join("Sources").join(parts[1]))
}

fn copy_checked(from: &Path, to: &Path, expected: &str) -> Res<()> {
    safe_regular_file(from)?;
    if sha256_b64_file(from)? != expected {
        return Err(MISSING_COPY.into());
    }
    if let Some(parent) = to.parent() {
        ensure_private_dir(parent)?;
    }
    fs::copy(from, to).map_err(|_| MISSING_COPY.to_string())?;
    set_private_file_perms(to);
    safe_regular_file(to)?;
    if sha256_b64_file(to)? != expected {
        return Err(MISSING_COPY.into());
    }
    Ok(())
}

fn db_content(dir: &Path) -> Res<String> {
    safe_regular_file(&dir.join(DB_FILE))?;
    let mut db = LibraryStore::open(dir)?;
    db.validate()?;
    let raw = db.load()?;
    // Explicitly drop db before returning so Windows releases the SQLite file lock immediately!
    drop(db);
    if raw.is_empty() {
        return Err(INVALID_COPY.into());
    }
    Ok(raw)
}

pub struct RecoveryVault {
    pub root: PathBuf,
}

impl RecoveryVault {
    pub fn new(root: PathBuf) -> Self {
        Self { root }
    }

    fn slots(&self) -> Res<Vec<PathBuf>> {
        let trash = self.root.join("Backups");
        if !trash.exists() {
            return Ok(Vec::new());
        }
        let mut out = Vec::new();
        for ent in fs::read_dir(&trash).map_err(|_| INVALID_COPY.to_string())? {
            let ent = ent.map_err(|_| INVALID_COPY.to_string())?;
            let p = ent.path();
            let name = ent.file_name().to_string_lossy().to_string();
            if name.len() >= 36 && is_valid_uuid(&name[name.len() - 36..]) && p.is_dir() {
                out.push(p);
            }
        }
        out.sort_by(|a, b| b.file_name().cmp(&a.file_name()));
        Ok(out)
    }

    pub fn list(&self) -> Res<Vec<Value>> {
        let mut out = Vec::new();
        for dir in self.slots()? {
            if let Ok(Value::Object(mut obj)) = read_json_file(&dir.join("action.json")) {
                if let Some(name) = dir.file_name().and_then(|s| s.to_str()) {
                    obj.insert("key".into(), Value::String(name.to_string()));
                }
                out.push(Value::Object(obj));
            }
        }
        Ok(out)
    }

    pub fn record(&self, key: &str) -> Res<String> {
        let slots = self.slots()?;
        let dir = slots
            .into_iter()
            .find(|p| p.file_name().and_then(|s| s.to_str()) == Some(key))
            .ok_or_else(|| INVALID_COPY.to_string())?;
        db_content(&dir)
    }

    pub fn restore_items(&self, raw: &str, store: &mut LibraryStore) -> Res<()> {
        let current = live_files(&store.load()?)?;
        let wanted = live_files(raw)?;
        let all = self.slots()?;
        let stage = ensure_private_dir(&self.root.join(format!("Recover-{}", Uuid::new_v4())))?;
        let mut job = PreparedTransfer::new(stage);
        for (path_key, digest) in wanted {
            if current.get(&path_key).map(|s| s.as_str()) == Some(digest.as_str()) {
                continue;
            }
            let dst = source_path(&self.root, &path_key)?;
            if dst.exists() {
                safe_regular_file(&dst)?;
                if sha256_b64_file(&dst)? != digest {
                    return Err(MISSING_COPY.into());
                }
                continue;
            }
            let mut found = false;
            for dir in &all {
                let dname = dir.file_name().and_then(|s| s.to_str()).unwrap_or("");
                if !dname.contains("-remove-") {
                    continue;
                }
                let src = source_path(dir, &path_key)?;
                if !src.exists() {
                    continue;
                }
                let temp = job.stage.join(Uuid::new_v4().to_string());
                copy_checked(&src, &temp, &digest)?;
                job.pending.push((temp, dst));
                found = true;
                break;
            }
            if !found {
                return Err(MISSING_COPY.into());
            }
        }
        let _ = store.checkpoint("restore", &[], &HashMap::new())?;
        job.commit(|| store.save(raw, false))
    }

    pub fn export_files(stage: &Path, root: &Path, output: &Path) -> Res<Value> {
        let raw = db_content(stage)?;
        let mut hashes = live_files(&raw)?;
        for (key, digest) in &hashes {
            copy_checked(&source_path(root, key)?, &source_path(stage, key)?, digest)?;
        }
        hashes.insert(DB_FILE.into(), sha256_b64_file(&stage.join(DB_FILE))?);
        let mut manifest = serde_json::Map::new();
        manifest.insert("format".into(), json!("ConField-1"));
        manifest.insert("files".into(), json!(hashes));
        manifest.insert("time".into(), json!(chrono::Utc::now().timestamp() as f64));
        let ext_refs = external_files(&raw);
        if !ext_refs.is_empty() {
            manifest.insert("externalRefs".into(), Value::Array(ext_refs));
        }
        let stamp = stage.join(STAMP_FILE);
        let encoded = canonical_json(&Value::Object(manifest))?;
        atomic_write(&stamp, encoded.as_bytes())?;
        let verify = read_json_file(&stamp)?;
        let verified_files: HashMap<String, String> =
            serde_json::from_value(verify.get("files").cloned().unwrap_or(Value::Null))
                .map_err(|_| INVALID_COPY.to_string())?;
        if verified_files != hashes {
            return Err(INVALID_COPY.into());
        }
        fs::rename(stage, output).map_err(|_| INVALID_COPY.to_string())?;
        Ok(json!({
            "name": output.file_name().and_then(|s| s.to_str()).unwrap_or(""),
            "files": hashes.len().saturating_sub(1),
            "path": output.to_string_lossy()
        }))
    }

    pub fn prepare(src: &Path, stage: &Path, prior: bool) -> Res<String> {
        let dst = stage.join(DB_FILE);
        let raw = if prior {
            let file = src.join("previous.json");
            let _ = read_json_file(&file)?;
            let text = fs::read_to_string(&file).map_err(|_| INVALID_COPY.to_string())?;
            {
                let mut db = LibraryStore::open(stage)?;
                db.save(&text, false)?;
                db.validate()?;
            }
            text
        } else {
            let manifest = read_json_file(&src.join(STAMP_FILE))?;
            if manifest.get("format").and_then(|v| v.as_str()) != Some("ConField-1") {
                return Err(INVALID_COPY.into());
            }
            let list: HashMap<String, String> =
                serde_json::from_value(manifest.get("files").cloned().unwrap_or(Value::Null))
                    .map_err(|_| INVALID_COPY.to_string())?;
            let digest = list.get(DB_FILE).ok_or_else(|| INVALID_COPY.to_string())?.clone();
            copy_checked(&src.join(DB_FILE), &dst, &digest)?;
            let text = db_content(stage)?;
            let mut required = live_files(&text)?;
            required.insert(DB_FILE.into(), digest);
            if required != list {
                return Err(INVALID_COPY.into());
            }
            text
        };
        for (key, digest) in live_files(&raw)? {
            copy_checked(&source_path(src, &key)?, &source_path(stage, &key)?, &digest)?;
        }
        Ok(raw)
    }
}
