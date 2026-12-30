use crate::store::LibraryStore;
use crate::util::{
    asset_path, ensure_private_dir, is_valid_uuid, set_private_file_perms, sha256_b64_file, Res,
};
use base64::Engine;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::path::{Path, PathBuf};
use uuid::Uuid;

const CONFLICT: &str = "The source changed, a copy is missing, or a file conflicts. Check the original and preview again.";

pub struct PreparedTransfer {
    pub stage: PathBuf,
    pub pending: Vec<(PathBuf, PathBuf)>,
}

impl PreparedTransfer {
    pub fn new(stage: PathBuf) -> Self {
        Self {
            stage,
            pending: Vec::new(),
        }
    }

    pub fn commit<F: FnOnce() -> Res<()>>(self, save: F) -> Res<()> {
        let mut placed: Vec<PathBuf> = Vec::new();
        let mut created: Vec<PathBuf> = Vec::new();
        let work: Res<()> = (|| {
            for (src, dst) in &self.pending {
                if let Some(dir) = dst.parent() {
                    if !dir.exists() {
                        ensure_private_dir(dir)?;
                        created.push(dir.to_path_buf());
                    }
                }
                fs::rename(src, dst).map_err(|_| "Import not committed. Check the workspace and free space, then retry.".to_string())?;
                placed.push(dst.clone());
            }
            save()
        })();
        if let Err(e) = work {
            for f in placed {
                let _ = fs::remove_file(f);
            }
            for dir in created {
                if fs::read_dir(&dir).map(|mut d| d.next().is_none()).unwrap_or(false) {
                    let _ = fs::remove_dir(dir);
                }
            }
            return Err(e);
        }
        Ok(())
    }
}

impl Drop for PreparedTransfer {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.stage);
    }
}

pub struct LegacyWorkspace {
    pub name: String,
    pub source: PathBuf,
    pub root: PathBuf,
}

impl LegacyWorkspace {
    pub fn new(name: &str, parent: &Path, root: &Path) -> Res<Self> {
        if !["Workspace", "Beta-15", "Preview-16", "Preview-15", "Independent-14"].contains(&name) {
            return Err("Incompatible workspace format".into());
        }
        let source = parent.join(name);
        if !source.exists() || !source.is_dir() {
            return Err(CONFLICT.into());
        }
        Ok(Self {
            name: name.to_string(),
            source,
            root: root.to_path_buf(),
        })
    }

    fn with_shared_lock<T, F: FnOnce() -> Res<T>>(&self, work: F) -> Res<T> {
        let lock_path = self.source.join("active.lock");
        let _guard = if lock_path.exists() {
            let f = File::open(&lock_path)
                .map_err(|_| "Close the previous app and retry the import.".to_string())?;
            f.try_lock_shared()
                .map_err(|_| "Close the previous app and retry the import.".to_string())?;
            Some(f)
        } else {
            None
        };
        work()
    }

    fn regular_nonempty(p: &Path) -> Res<u64> {
        let meta = fs::symlink_metadata(p).map_err(|_| CONFLICT.to_string())?;
        if meta.file_type().is_symlink() || !meta.is_file() || meta.len() == 0 {
            return Err(CONFLICT.into());
        }
        Ok(meta.len())
    }

    fn snapshot(&self) -> Res<String> {
        if self.name == "Independent-14" {
            let u = self.source.join("workspace.json");
            let sz = Self::regular_nonempty(&u)?;
            if sz >= 48_000_000 {
                return Err(CONFLICT.into());
            }
            return fs::read_to_string(&u).map_err(|_| CONFLICT.to_string());
        }
        let stage = ensure_private_dir(&self.root.join(format!("Import-{}", Uuid::new_v4())))?;
        let res: Res<String> = (|| {
            if self.source.join("ConField.sqlite-journal").exists() {
                return Err(CONFLICT.into());
            }
            for suffix in ["", "-wal"] {
                let fname = format!("ConField.sqlite{suffix}");
                let src = self.source.join(&fname);
                if !suffix.is_empty() {
                    if !src.exists() || fs::metadata(&src).map(|m| m.len()).unwrap_or(0) == 0 {
                        continue;
                    }
                }
                Self::regular_nonempty(&src)?;
                let dst = stage.join(&fname);
                fs::copy(&src, &dst).map_err(|_| CONFLICT.to_string())?;
                set_private_file_perms(&dst);
            }
            let mut store = LibraryStore::open(&stage)?;
            store.validate()?;
            store.load()
        })();
        let _ = fs::remove_dir_all(&stage);
        res
    }

    fn token(raw: &str) -> String {
        let mut h = Sha256::new();
        h.update(raw.as_bytes());
        base64::engine::general_purpose::STANDARD.encode(h.finalize())
    }

    pub fn preview(&self) -> Res<Value> {
        self.with_shared_lock(|| {
            let raw = self.snapshot()?;
            if raw.is_empty() {
                return Err("The selected workspace is empty. Choose another one.".into());
            }
            Ok(json!({
                "raw": raw,
                "token": Self::token(&raw),
                "kind": if self.name == "Independent-14" { "v14" } else { "sqlite" }
            }))
        })
    }

    fn located(&self, owner: &str, file: &str, parent: &Path) -> Res<PathBuf> {
        let old = parent.join("材料").join(owner);
        let dir = if old.exists() { old } else { parent.join("Sources").join(owner) };
        asset_path(file, &dir)
    }

    pub fn stage_files(
        &self,
        preview_token: &str,
        files: &[HashMap<String, String>],
    ) -> Res<PreparedTransfer> {
        self.with_shared_lock(|| {
            let raw = self.snapshot()?;
            if Self::token(&raw) != preview_token {
                return Err(CONFLICT.into());
            }
            let stage = ensure_private_dir(&self.root.join(format!("Import-{}", Uuid::new_v4())))?;
            let mut job = PreparedTransfer::new(stage);
            for f in files {
                let from = f.get("source").filter(|s| is_valid_uuid(s)).ok_or_else(|| CONFLICT.to_string())?;
                let owner = f.get("owner").filter(|s| is_valid_uuid(s)).ok_or_else(|| CONFLICT.to_string())?;
                let key = f.get("id").ok_or_else(|| CONFLICT.to_string())?;
                let expected = f.get("digest").filter(|s| !s.is_empty()).ok_or_else(|| CONFLICT.to_string())?;
                let src = self.located(from, key, &self.source)?;
                let dst = self.located(owner, key, &self.root)?;
                Self::regular_nonempty(&src)?;
                if dst.exists() {
                    Self::regular_nonempty(&dst)?;
                    if sha256_b64_file(&src)? != *expected || sha256_b64_file(&dst)? != *expected {
                        return Err(CONFLICT.into());
                    }
                    continue;
                }
                let temp = job.stage.join(Uuid::new_v4().to_string());
                fs::copy(&src, &temp).map_err(|_| CONFLICT.to_string())?;
                set_private_file_perms(&temp);
                Self::regular_nonempty(&temp)?;
                if sha256_b64_file(&temp)? != *expected {
                    return Err(CONFLICT.into());
                }
                job.pending.push((temp, dst));
            }
            Ok(job)
        })
    }
}
