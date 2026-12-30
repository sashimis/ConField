use base64::Engine;
use chrono::{FixedOffset, Utc};
use regex::Regex;
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub type Obj = Map<String, Value>;
pub type Res<T> = Result<T, String>;

pub fn supported_kinds() -> HashMap<&'static str, &'static str> {
    HashMap::from([
        ("pdf", "pdf"),
        ("docx", "word"),
        ("txt", "note"),
        ("md", "note"),
        ("csv", "table"),
        ("tsv", "table"),
        ("xlsx", "table"),
        ("xls", "table"),
        ("mp3", "audio"),
        ("wav", "audio"),
        ("m4a", "audio"),
        ("aiff", "audio"),
        ("aac", "audio"),
        ("mp4", "video"),
        ("mov", "video"),
        ("m4v", "video"),
        ("jpg", "image"),
        ("jpeg", "image"),
        ("png", "image"),
        ("heic", "image"),
    ])
}

pub fn mime_for_ext(ext: &str) -> &'static str {
    match ext {
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "m4a" | "aac" => "audio/mp4",
        "aiff" => "audio/aiff",
        "mp4" | "m4v" => "video/mp4",
        "mov" => "video/quicktime",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "pdf" => "application/pdf",
        _ => "application/octet-stream",
    }
}

pub fn set_private_file_perms(path: &Path) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(path, fs::Permissions::from_mode(0o600));
    }
    #[cfg(not(unix))]
    {
        let _ = path;
    }
}

pub fn ensure_private_dir(path: &Path) -> Res<PathBuf> {
    fs::create_dir_all(path).map_err(|e| format!("Cannot create directory: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(path, fs::Permissions::from_mode(0o700));
    }
    Ok(path.to_path_buf())
}

pub fn is_valid_uuid(s: &str) -> bool {
    Uuid::parse_str(s).is_ok()
}

pub fn asset_path(name: &str, base: &Path) -> Res<PathBuf> {
    let rx = Regex::new(r"^[A-Fa-f0-9-]{36}\.[a-z0-9]+$").unwrap();
    if !rx.is_match(name) {
        return Err("Invalid source ID. Import the file again.".into());
    }
    let ext = Path::new(name)
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    if !supported_kinds().contains_key(ext.as_str()) {
        return Err("Invalid source ID. Import the file again.".into());
    }
    let full = base.join(name);
    if full.exists() {
        let meta = fs::symlink_metadata(&full)
            .map_err(|_| "Source link changed. Import the file again.".to_string())?;
        if meta.file_type().is_symlink() {
            return Err("Source link changed. Import the file again.".into());
        }
    }
    Ok(full)
}

pub fn sha256_b64_file(path: &Path) -> Res<String> {
    let mut f = File::open(path).map_err(|_| "Copy not found. Import the original again.".to_string())?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 65536];
    loop {
        let n = f.read(&mut buf).map_err(|e| format!("Read failed: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(base64::engine::general_purpose::STANDARD.encode(hasher.finalize()))
}

pub fn sha256_hex_str(s: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(s.as_bytes());
    hasher.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

pub fn copy_with_digest(src: &Path, dst: &Path) -> Res<(String, u64)> {
    let mut input = File::open(src).map_err(|_| "Choose a supported local file.".to_string())?;
    let mut output = File::create(dst).map_err(|e| format!("Copy failed: {e}"))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 65536];
    let mut total = 0u64;
    loop {
        let n = input.read(&mut buf).map_err(|e| format!("Read failed: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        output.write_all(&buf[..n]).map_err(|e| format!("Write failed: {e}"))?;
        total += n as u64;
    }
    output.sync_all().map_err(|e| format!("Sync failed: {e}"))?;
    drop(output);
    set_private_file_perms(dst);
    Ok((base64::engine::general_purpose::STANDARD.encode(hasher.finalize()), total))
}

pub fn ingest_files(urls: &[PathBuf], base: &Path, copy_err: &str) -> Vec<Value> {
    let kinds = supported_kinds();
    urls.iter()
        .map(|u| {
            let fname = u
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("file")
                .to_string();
            let res: Res<Value> = (|| {
                let ext = u
                    .extension()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .to_lowercase();
                let kind = *kinds
                    .get(ext.as_str())
                    .ok_or_else(|| "Choose a supported local file.".to_string())?;
                let meta = fs::metadata(u).map_err(|_| "Choose a supported local file.".to_string())?;
                if !meta.is_file() {
                    return Err("Choose a supported local file.".into());
                }
                let size = meta.len();
                if size == 0 {
                    return Err("The file is empty. Check the original.".into());
                }
                let id = format!("{}.{}", Uuid::new_v4().to_string().to_uppercase(), ext);
                let target = asset_path(&id, base)?;
                let (digest, written) = match copy_with_digest(u, &target) {
                    Ok(v) => v,
                    Err(e) => {
                        let _ = fs::remove_file(&target);
                        return Err(e);
                    }
                };
                if written != size {
                    let _ = fs::remove_file(&target);
                    return Err("The file changed during import. Try again.".into());
                }
                Ok(serde_json::json!({
                    "name": fname,
                    "id": id,
                    "kind": kind,
                    "size": size,
                    "digest": digest
                }))
            })();
            match res {
                Ok(v) => v,
                Err(_) => serde_json::json!({ "error": format!("{fname}{copy_err}") }),
            }
        })
        .collect()
}

pub fn atomic_write(path: &Path, data: &[u8]) -> Res<()> {
    let parent = path.parent().ok_or_else(|| "Invalid file path.".to_string())?;
    ensure_private_dir(parent)?;
    let tmp = parent.join(format!(".tmp-{}", Uuid::new_v4()));
    fs::write(&tmp, data).map_err(|e| format!("Write failed: {e}"))?;
    set_private_file_perms(&tmp);
    #[cfg(windows)]
    {
        if path.exists() {
            let _ = fs::remove_file(path);
        }
    }
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("Rename failed: {e}")
    })?;
    Ok(())
}

pub fn shanghai_stamp() -> String {
    let tz = FixedOffset::east_opt(8 * 3600).unwrap();
    Utc::now().with_timezone(&tz).format("%Y%m%d-%H%M%S").to_string()
}

pub fn shanghai_date() -> String {
    let tz = FixedOffset::east_opt(8 * 3600).unwrap();
    Utc::now().with_timezone(&tz).format("%Y%m%d").to_string()
}

pub fn now_ms() -> i64 {
    Utc::now().timestamp_millis()
}

pub fn canonical_json(v: &Value) -> Res<String> {
    fn sort_val(v: &Value) -> Value {
        match v {
            Value::Object(map) => {
                let mut keys: Vec<&String> = map.keys().collect();
                keys.sort();
                let mut out = Map::new();
                for k in keys {
                    out.insert(k.clone(), sort_val(&map[k]));
                }
                Value::Object(out)
            }
            Value::Array(arr) => Value::Array(arr.iter().map(sort_val).collect()),
            _ => v.clone(),
        }
    }
    serde_json::to_string(&sort_val(v)).map_err(|e| format!("JSON encode error: {e}"))
}
