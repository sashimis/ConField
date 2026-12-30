use crate::util::{supported_kinds, Res};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub const BIBLIOGRAPHY_TYPES: &[&str] = &["bib", "ris", "json"];

pub struct ImportBatch {
    pub token: String,
    pub urls: Vec<PathBuf>,
    pub staged: Vec<PathBuf>,
    pub copying: bool,
    pub used: HashSet<usize>,
}

impl ImportBatch {
    pub fn new(urls: Vec<PathBuf>) -> Self {
        Self {
            token: Uuid::new_v4().to_string(),
            urls,
            staged: Vec::new(),
            copying: false,
            used: HashSet::new(),
        }
    }

    pub fn issue(p: &Path) -> Option<&'static str> {
        let fname = p.file_name()?.to_str()?;
        if fname.starts_with('.') {
            return Some("file");
        }
        let meta = fs::symlink_metadata(p).ok()?;
        if meta.file_type().is_symlink() || !meta.is_file() {
            return Some("file");
        }
        let len = meta.len();
        if len == 0 {
            return Some("empty");
        }
        let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
        if BIBLIOGRAPHY_TYPES.contains(&ext.as_str()) {
            return if len > 8_000_000 { Some("large") } else { None };
        }
        if !supported_kinds().contains_key(ext.as_str()) {
            return Some("format");
        }
        None
    }

    pub fn manifest(&self) -> Vec<Value> {
        let kinds = supported_kinds();
        let mut seen = HashSet::new();
        self.urls
            .iter()
            .enumerate()
            .map(|(index, u)| {
                let ext = u.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
                let key = u.to_string_lossy().to_string();
                let reason = if seen.insert(key) {
                    Self::issue(u).unwrap_or("")
                } else {
                    "repeat"
                };
                let size = fs::metadata(u).map(|m| m.len()).unwrap_or(0);
                json!({
                    "index": index,
                    "name": u.file_name().and_then(|s| s.to_str()).unwrap_or("file"),
                    "ext": ext,
                    "error": reason,
                    "kind": kinds.get(ext.as_str()).copied().unwrap_or("bib"),
                    "size": size
                })
            })
            .collect()
    }

    pub fn take(&mut self, index: usize, bibliography: bool) -> Res<PathBuf> {
        if index >= self.urls.len() || self.copying || self.used.contains(&index) {
            return Err("File unavailable. Select the files again.".into());
        }
        let u = &self.urls[index];
        if Self::issue(u).is_some() {
            return Err("File unavailable. Select the files again.".into());
        }
        let ext = u.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
        if BIBLIOGRAPHY_TYPES.contains(&ext.as_str()) != bibliography {
            return Err("File unavailable. Select the files again.".into());
        }
        self.used.insert(index);
        Ok(u.clone())
    }

    pub fn discard(&mut self) {
        for p in self.staged.drain(..) {
            let _ = fs::remove_file(p);
        }
    }
}
