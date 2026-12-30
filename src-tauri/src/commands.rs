use crate::batch::{ImportBatch, BIBLIOGRAPHY_TYPES};
use crate::markdown;
use crate::recovery::{RecoveryVault, DB_FILE, INVALID_COPY};
use crate::store::LibraryStore;
use crate::transfer::LegacyWorkspace;
use crate::util::{
    asset_path, atomic_write, ensure_private_dir, ingest_files, is_valid_uuid, mime_for_ext,
    now_ms, sha256_b64_file, shanghai_date, shanghai_stamp, supported_kinds, Res,
};
use crate::zotero;
use base64::Engine;
use fs2::FileExt;
use image::codecs::jpeg::JpegEncoder;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Instant, UNIX_EPOCH};
use tauri::{Emitter, WebviewWindow};
use uuid::Uuid;

pub struct AppState {
    pub base_folder: PathBuf,
    pub root: Mutex<PathBuf>,
    /// Wrapped in Option so Windows releases mandatory SQLite file locks before directory swaps.
    pub store: Mutex<Option<LibraryStore>>,
    pub preview_dir: Mutex<Option<PathBuf>>,
    pub batch: Mutex<Option<ImportBatch>>,
    pub workspace_blocked: Mutex<bool>,
    pub block_reason: Mutex<String>,
    pub ready: Mutex<bool>,
    pub dirty: Mutex<bool>,
    pub language: Mutex<String>,
    pub chinese: HashMap<String, String>,
    pub last_backup: Mutex<Option<Instant>>,
    pub _lock_file: Option<File>,
}

impl AppState {
    pub fn init() -> Res<Self> {
        let base_folder = if let Ok(ov) = std::env::var("CONFIELD_HOME") {
            PathBuf::from(ov)
        } else {
            let dir = dirs::data_dir()
                .ok_or_else(|| "Cannot resolve OS application data directory.".to_string())?;
            dir.join("ConField-Rust")
        };
        ensure_private_dir(&base_folder)?;

        let lock_path = base_folder.join("daily-safe.lock");
        let lock_file = File::options()
            .create(true)
            .read(true)
            .write(true)
            .open(&lock_path)
            .map_err(|_| "Workspace unavailable. Close other ConField windows and check folder permissions.".to_string())?;
        lock_file
            .try_lock_exclusive()
            .map_err(|_| "Workspace unavailable. Close other ConField windows and check folder permissions.".to_string())?;

        let mut workspace_blocked = false;
        let mut block_reason = String::new();
        let root = match Self::resolve_initial_root(&base_folder) {
            Ok(r) => r,
            Err(_) => {
                workspace_blocked = true;
                block_reason = INVALID_COPY.to_string();
                base_folder.clone()
            }
        };

        let lang_file = root.join("language.txt");
        let language = fs::read_to_string(&lang_file)
            .ok()
            .filter(|s| s == "en" || s == "zh-Hans")
            .unwrap_or_else(|| "zh-Hans".to_string());

        let chinese: HashMap<String, String> =
            serde_json::from_str(include_str!("../../zh-Hans.json")).unwrap_or_default();

        let store_opt = if workspace_blocked {
            None
        } else {
            match LibraryStore::open(&root).and_then(|mut s| {
                s.validate()?;
                let _ = s.load()?;
                Ok(s)
            }) {
                Ok(s) => Some(s),
                Err(e) => {
                    workspace_blocked = true;
                    block_reason = e;
                    None
                }
            }
        };

        Ok(Self {
            base_folder,
            root: Mutex::new(root),
            store: Mutex::new(store_opt),
            preview_dir: Mutex::new(None),
            batch: Mutex::new(None),
            workspace_blocked: Mutex::new(workspace_blocked),
            block_reason: Mutex::new(block_reason),
            ready: Mutex::new(false),
            dirty: Mutex::new(false),
            language: Mutex::new(language),
            chinese,
            last_backup: Mutex::new(None),
            _lock_file: Some(lock_file),
        })
    }

    fn select_root(base: &Path, name: &str) -> Res<PathBuf> {
        let valid = name == "Workspace-Safe"
            || (name.starts_with("Recovered-") && is_valid_uuid(&name["Recovered-".len()..]));
        if !valid {
            return Err(INVALID_COPY.into());
        }
        Ok(base.join(name))
    }

    fn resolve_initial_root(base: &Path) -> Res<PathBuf> {
        let sel = base.join("active-safe.txt");
        if !sel.exists() {
            return ensure_private_dir(&Self::select_root(base, "Workspace-Safe")?);
        }
        let name = fs::read_to_string(&sel).map_err(|_| INVALID_COPY.to_string())?;
        let dir = Self::select_root(base, name.trim())?;
        if !dir.join(DB_FILE).is_file() {
            return Err(INVALID_COPY.into());
        }
        Ok(dir)
    }

    pub fn tr(&self, text: &str) -> String {
        let lang = self.language.lock().unwrap();
        if *lang == "zh-Hans" {
            self.chinese.get(text).cloned().unwrap_or_else(|| text.to_string())
        } else {
            text.to_string()
        }
    }

    pub fn current_root(&self) -> PathBuf {
        self.root.lock().unwrap().clone()
    }

    pub fn discard_preview(&self) {
        if let Some(dir) = self.preview_dir.lock().unwrap().take() {
            let _ = fs::remove_dir_all(dir);
        }
    }

    pub fn source_dir(&self, id: &str) -> Res<PathBuf> {
        if !is_valid_uuid(id) {
            return Err("Select a project first.".into());
        }
        let root = self.current_root();
        let legacy = root.join("材料").join(id);
        let dir = if legacy.exists() {
            legacy
        } else {
            root.join("Sources").join(id)
        };
        ensure_private_dir(&dir)
    }

    fn resolve_file(&self, data: &Value) -> Res<PathBuf> {
        if let Some(ext_path) = data.get("externalPath").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
            let p = PathBuf::from(ext_path);
            let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
            if p.is_file() && supported_kinds().contains_key(ext.as_str()) {
                return Ok(p);
            }
            return Err("External file not found. Check the Zotero storage folder.".into());
        }
        let project = data.get("project").and_then(|v| v.as_str()).unwrap_or("");
        let id = data.get("id").and_then(|v| v.as_str()).unwrap_or("");
        let base = self.source_dir(project)?;
        asset_path(id, &base)
    }

    fn workspace_save(&self, raw: &str) -> Res<()> {
        if *self.workspace_blocked.lock().unwrap() || !*self.ready.lock().unwrap() {
            return Err("Close the previous app and retry the import.".into());
        }
        if raw.len() >= 48_000_000 {
            return Err("Save failed. Export your draft, then shorten long notes and try again.".into());
        }
        let obj: Value = serde_json::from_str(raw)
            .map_err(|_| "Save failed. Export your draft, then shorten long notes and try again.".to_string())?;
        if obj.get("schema").and_then(|v| v.as_str()) != Some("confield16") || !obj.get("projects").map(|v| v.is_array()).unwrap_or(false) {
            return Err("Save failed. Export your draft, then shorten long notes and try again.".into());
        }
        let root = self.current_root();
        let mut guard = self.store.lock().unwrap();
        let store = guard.as_mut().ok_or_else(|| "Cannot open or save the personal library. Back up the workspace and check disk space.".to_string())?;
        let mut last_bk = self.last_backup.lock().unwrap();
        let should_bk = last_bk.map(|t| t.elapsed().as_secs() > 120).unwrap_or(true);
        if should_bk {
            if let Ok(old) = store.load() {
                if !old.is_empty() && serde_json::from_str::<Value>(&old).is_ok() {
                    let _ = atomic_write(&root.join("previous.json"), old.as_bytes());
                }
            }
            *last_bk = Some(Instant::now());
        }
        store.save(raw, false)?;
        *self.dirty.lock().unwrap() = false;
        Ok(())
    }

    pub fn receive_dropped_files(&self, window: &WebviewWindow, paths: Vec<PathBuf>, local_pdf_name: Option<String>) -> bool {
        if !*self.ready.lock().unwrap() || *self.workspace_blocked.lock().unwrap() || paths.is_empty() {
            return false;
        }
        if paths.len() > 100 {
            let _ = window.eval("window.dropLimit?.()");
            return false;
        }
        let mut batch_guard = self.batch.lock().unwrap();
        if batch_guard.is_some() {
            return false;
        }
        let current = ImportBatch::new(paths);
        let token = current.token.clone();
        let mut manifest = current.manifest();
        if let Some(title) = local_pdf_name {
            if let Some(first) = manifest.first_mut().and_then(|v| v.as_object_mut()) {
                first.insert("name".into(), json!(title));
                first.insert("fromProject".into(), json!(true));
            }
        }
        *batch_guard = Some(current);
        drop(batch_guard);
        let tok_js = serde_json::to_string(&token).unwrap_or_default();
        let rows_js = serde_json::to_string(&manifest).unwrap_or_else(|_| "[]".into());
        let _ = window.eval(&format!("window.reviewFiles?.({tok_js},{rows_js})"));
        true
    }
}

pub fn validate_external_link(raw_url: &str) -> Res<String> {
    let lower = raw_url.trim().to_lowercase();
    if lower.starts_with("zotero://") {
        return Ok("zotero".into());
    }
    if lower.starts_with("obsidian://") {
        return Ok("obsidian".into());
    }
    Err("Only zotero:// and obsidian:// links are allowed.".into())
}

fn preview_image_b64(path: &Path) -> Res<Value> {
    let img = image::open(path).map_err(|_| "Cannot preview this image. Try PNG or JPEG.".to_string())?;
    let thumb = img.thumbnail(1800, 1800).to_rgb8();
    let mut out = Cursor::new(Vec::new());
    let mut enc = JpegEncoder::new_with_quality(&mut out, 90);
    enc.encode(
        thumb.as_raw(),
        thumb.width(),
        thumb.height(),
        image::ExtendedColorType::Rgb8,
    )
    .map_err(|_| "Cannot render this page. Open the copy in Finder.".to_string())?;
    let b64 = base64::engine::general_purpose::STANDARD.encode(out.into_inner());
    Ok(json!({ "data": b64, "total": 1, "text": "" }))
}

fn reveal_in_os(path: &Path) -> Res<()> {
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg("-R")
            .arg(path)
            .spawn()
            .map_err(|e| format!("Reveal failed: {e}"))?;
        Ok(())
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(format!("/select,{}", path.to_string_lossy()))
            .spawn()
            .map_err(|e| format!("Reveal failed: {e}"))?;
        Ok(())
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let target = path.parent().unwrap_or(path);
        open::that(target).map_err(|e| format!("Reveal failed: {e}"))
    }
}

#[tauri::command]
pub async fn desk(
    state: tauri::State<'_, AppState>,
    window: WebviewWindow,
    payload: Value,
) -> Result<Value, String> {
    let op = payload
        .get("op")
        .and_then(|v| v.as_str())
        .ok_or_else(|| state.tr("Please reopen ConField."))?;

    let allowed_when_blocked = [
        "language", "root", "previewBackup", "previewPrevious", "discardPreview",
        "activateCopy", "workspaces", "switchCopy", "export",
    ];
    if *state.workspace_blocked.lock().unwrap() && !allowed_when_blocked.contains(&op) {
        let reason = state.block_reason.lock().unwrap().clone();
        let msg = if reason.is_empty() {
            "Reopen ConField to use the selected workspace."
        } else {
            reason.as_str()
        };
        return Err(state.tr(msg));
    }

    let res: Res<Value> = match op {
        "language" => {
            if let Some(lang) = payload.get("locale").and_then(|v| v.as_str()) {
                if lang == "en" || lang == "zh-Hans" {
                    let _ = atomic_write(&state.current_root().join("language.txt"), lang.as_bytes());
                    *state.language.lock().unwrap() = lang.to_string();
                }
            }
            Ok(json!(state.language.lock().unwrap().clone()))
        }
        "load" => {
            let mut guard = state.store.lock().unwrap();
            let store = guard.as_mut().ok_or_else(|| "Cannot open or save the personal library. Back up the workspace and check disk space.".to_string())?;
            match store.load() {
                Ok(raw) => Ok(json!(raw)),
                Err(e) => {
                    *state.workspace_blocked.lock().unwrap() = true;
                    Err(e)
                }
            }
        }
        "ready" => {
            *state.ready.lock().unwrap() = true;
            Ok(json!(true))
        }
        "dirty" => {
            *state.dirty.lock().unwrap() = true;
            Ok(json!(true))
        }
        "blockWrites" => {
            *state.workspace_blocked.lock().unwrap() = true;
            Ok(json!(true))
        }
        "save" => {
            let raw = payload.get("raw").and_then(|v| v.as_str()).unwrap_or("");
            state.workspace_save(raw)?;
            Ok(json!(true))
        }
        "protectedSave" => {
            let raw = payload.get("raw").and_then(|v| v.as_str()).unwrap_or("");
            let reason = payload.get("reason").and_then(|v| v.as_str()).unwrap_or("");
            if raw.len() >= 48_000_000 {
                return Err(state.tr("Save failed. Check permissions and disk space."));
            }
            let removed: Vec<HashMap<String, String>> = payload
                .get("removed")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let record: HashMap<String, String> = payload
                .get("record")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let mut guard = state.store.lock().unwrap();
            let store = guard.as_mut().ok_or_else(|| "Save failed. Check permissions and disk space.".to_string())?;
            let bk = store.checkpoint(reason, &removed, &record)?;
            store.save(raw, true)?;
            *state.dirty.lock().unwrap() = false;
            Ok(json!(bk))
        }
        "patchDraft" => {
            let pid = payload.get("projectId").and_then(|v| v.as_str()).unwrap_or("");
            let draft = payload.get("draft").ok_or_else(|| "Save failed. Check permissions and disk space.".to_string())?;
            let updated = payload.get("updated").and_then(|v| v.as_i64()).unwrap_or_else(now_ms);
            let mut guard = state.store.lock().unwrap();
            let store = guard.as_mut().ok_or_else(|| "Save failed. Check permissions and disk space.".to_string())?;
            store.patch_draft(pid, draft, updated)?;
            *state.dirty.lock().unwrap() = false;
            Ok(json!(true))
        }
        "upsertEntries" => {
            let list = payload.get("entries").and_then(|v| v.as_array()).ok_or_else(|| "Save failed. Check permissions and disk space.".to_string())?;
            let mut guard = state.store.lock().unwrap();
            let store = guard.as_mut().ok_or_else(|| "Save failed. Check permissions and disk space.".to_string())?;
            let n = store.upsert_entries(list)?;
            Ok(json!({ "updated": n }))
        }
        "upsertExternalBindings" => {
            let list = payload.get("bindings").and_then(|v| v.as_array()).ok_or_else(|| "Save failed. Check permissions and disk space.".to_string())?;
            let mut guard = state.store.lock().unwrap();
            let store = guard.as_mut().ok_or_else(|| "Save failed. Check permissions and disk space.".to_string())?;
            store.upsert_external_bindings(list)?;
            Ok(json!(true))
        }
        "upsertCompiledCard" => {
            let card = payload.get("card").ok_or_else(|| "Save failed. Check permissions and disk space.".to_string())?;
            let mut guard = state.store.lock().unwrap();
            let store = guard.as_mut().ok_or_else(|| "Save failed. Check permissions and disk space.".to_string())?;
            store.upsert_compiled_card(card)?;
            Ok(json!(true))
        }
        "deleteCompiledCard" => {
            let cid = payload.get("card_id").and_then(|v| v.as_str()).unwrap_or("");
            let mut guard = state.store.lock().unwrap();
            let store = guard.as_mut().ok_or_else(|| "Save failed. Check permissions and disk space.".to_string())?;
            store.delete_compiled_card(cid)?;
            Ok(json!(true))
        }
        "checkCardDrift" => {
            let guard = state.store.lock().unwrap();
            let store = guard.as_ref().ok_or_else(|| "Cannot open or save the personal library. Back up the workspace and check disk space.".to_string())?;
            Ok(json!(store.check_compiled_card_drift()?))
        }
        "verifyPageOffset" => {
            let receipt = payload.get("receipt").ok_or_else(|| "Save failed. Check permissions and disk space.".to_string())?;
            let mut guard = state.store.lock().unwrap();
            let store = guard.as_mut().ok_or_else(|| "Save failed. Check permissions and disk space.".to_string())?;
            store.upsert_page_offset_receipt(receipt)?;
            Ok(json!(true))
        }
        "findEntries" => {
            let q: String = payload.get("q").and_then(|v| v.as_str()).unwrap_or("").chars().take(160).collect();
            let guard = state.store.lock().unwrap();
            let store = guard.as_ref().ok_or_else(|| "Cannot open or save the personal library. Back up the workspace and check disk space.".to_string())?;
            Ok(json!(store.search(&q)?))
        }
        "entryVersions" => {
            let id = payload.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let guard = state.store.lock().unwrap();
            let store = guard.as_ref().ok_or_else(|| "Cannot open or save the personal library. Back up the workspace and check disk space.".to_string())?;
            Ok(json!(store.versions(id)?))
        }
        "root" => {
            open::that(state.current_root()).map_err(|e| format!("Open failed: {e}"))?;
            Ok(json!(true))
        }
        "reveal" => {
            let p = state.resolve_file(&payload)?;
            if !p.is_file() {
                return Err(state.tr("Copy not found. Import the original again."));
            }
            reveal_in_os(&p)?;
            Ok(json!(true))
        }
        "openExternalLink" => {
            let raw = payload.get("url").and_then(|v| v.as_str()).unwrap_or("");
            let _scheme = validate_external_link(raw)?;
            open::that(raw).map_err(|e| format!("Open link failed: {e}"))?;
            Ok(json!(true))
        }
        "preview" => {
            let p = state.resolve_file(&payload)?;
            let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
            let kinds = supported_kinds();
            let kind = *kinds.get(ext.as_str()).ok_or_else(|| "Cannot preview. Check the page number and file format, or open the copy in Finder.".to_string())?;
            let meta = fs::metadata(&p).map_err(|_| "Copy not found. Import the original again.".to_string())?;
            if kind == "pdf" {
                if meta.len() > 128 * 1024 * 1024 {
                    return Err(state.tr("The file exceeds the 24 MiB preview limit. Open it in Finder or split it before importing."));
                }
                let bytes = fs::read(&p).map_err(|_| "Copy not found. Import the original again.".to_string())?;
                let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
                Ok(json!({ "kind": "pdf", "pdfBase64": b64 }))
            } else if kind == "image" {
                preview_image_b64(&p)
            } else {
                if meta.len() > 24 * 1024 * 1024 {
                    return Err(state.tr("The file exceeds the 24 MiB preview limit. Open it in Finder or split it before importing."));
                }
                let bytes = fs::read(&p).map_err(|_| "Copy not found. Import the original again.".to_string())?;
                Ok(json!({ "data": base64::engine::general_purpose::STANDARD.encode(bytes) }))
            }
        }
        "readPdfBytes" => {
            let p = state.resolve_file(&payload)?;
            let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
            if ext != "pdf" {
                return Err(state.tr("Select a PDF."));
            }
            let is_ext = payload.get("externalPath").and_then(|v| v.as_str()).map(|s| !s.is_empty()).unwrap_or(false);
            if !is_ext {
                let digest = payload.get("digest").and_then(|v| v.as_str()).unwrap_or("");
                if sha256_b64_file(&p)? != digest {
                    return Err(state.tr("Source link changed. Import the file again."));
                }
            }
            let bytes = fs::read(&p).map_err(|_| "Cannot read PDF. Check the file or password.".to_string())?;
            Ok(json!({ "pdfBase64": base64::engine::general_purpose::STANDARD.encode(bytes) }))
        }
        "storeIndexPages" => {
            let project = payload.get("project").and_then(|v| v.as_str()).unwrap_or("");
            let att_id = payload.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let total = payload.get("total").and_then(|v| v.as_u64()).unwrap_or(0);
            let pages: Vec<String> = payload
                .get("pages")
                .and_then(|v| v.as_array())
                .map(|arr| arr.iter().filter_map(|x| x.as_str().map(String::from)).collect())
                .unwrap_or_default();
            let text_count = pages.iter().filter(|s| !s.is_empty()).count();
            let indexed = pages.len();
            let mut guard = state.store.lock().unwrap();
            let store = guard.as_mut().ok_or_else(|| "Index failed. Try again.".to_string())?;
            store.index_pages(&pages, att_id, project)?;
            Ok(json!({ "total": total, "indexed": indexed, "text": text_count }))
        }
        "readMedia" => {
            let p = state.resolve_file(&payload)?;
            let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
            let kind = supported_kinds().get(ext.as_str()).copied().unwrap_or("");
            if kind != "audio" && kind != "video" {
                return Err(state.tr("Import a playable audio or video file."));
            }
            let meta = fs::metadata(&p).map_err(|_| "Copy not found. Import the original again.".to_string())?;
            if meta.len() > 64 * 1024 * 1024 {
                return Err(state.tr("The file exceeds the 24 MiB preview limit. Open it in Finder or split it before importing."));
            }
            let bytes = fs::read(&p).map_err(|_| "Copy not found. Import the original again.".to_string())?;
            Ok(json!({
                "kind": kind,
                "mime": mime_for_ext(&ext),
                "data": base64::engine::general_purpose::STANDARD.encode(bytes)
            }))
        }
        "verify" => {
            let project = payload.get("project").and_then(|v| v.as_str()).unwrap_or("");
            let files = payload.get("files").and_then(|v| v.as_array()).ok_or_else(|| "Invalid source list. Select the files again.".to_string())?;
            let dir = state.source_dir(project)?;
            let mut invalid = Vec::new();
            for f in files {
                let code = f.get("code").and_then(|v| v.as_str()).unwrap_or("?").to_string();
                if let Some(ext_path) = f.get("externalPath").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
                    if !Path::new(ext_path).is_file() {
                        invalid.push(code);
                    }
                    continue;
                }
                let ok = (|| -> bool {
                    let Some(id) = f.get("id").and_then(|v| v.as_str()) else { return false };
                    let Some(digest) = f.get("digest").and_then(|v| v.as_str()) else { return false };
                    let Ok(u) = asset_path(id, &dir) else { return false };
                    sha256_b64_file(&u).map(|h| h == digest).unwrap_or(false)
                })();
                if !ok {
                    invalid.push(code);
                }
            }
            Ok(json!(invalid))
        }
        "chooseFiles" => {
            let mut exts: Vec<&str> = supported_kinds().keys().copied().collect();
            exts.extend_from_slice(BIBLIOGRAPHY_TYPES);
            if let Some(paths) = rfd::FileDialog::new()
                .set_title(&state.tr("Import Sources"))
                .add_filter("Supported files", &exts)
                .pick_files()
            {
                state.receive_dropped_files(&window, paths, None);
            }
            Ok(json!(true))
        }
        "import" | "attachPdf" => {
            let project = payload.get("project").and_then(|v| v.as_str()).unwrap_or("");
            let dir = state.source_dir(project)?;
            let copy_err = state.tr(": Copy failed. Check the format, permissions and available disk space.");
            let picked = if op == "attachPdf" {
                rfd::FileDialog::new()
                    .set_title(&state.tr("Attach PDF"))
                    .add_filter("PDF", &["pdf"])
                    .pick_file()
                    .map(|p| vec![p])
            } else {
                let exts: Vec<&str> = supported_kinds().keys().copied().collect();
                rfd::FileDialog::new()
                    .set_title(&state.tr("Import Sources"))
                    .add_filter("Sources", &exts)
                    .pick_files()
            };
            let Some(urls) = picked else {
                return Ok(json!([]));
            };
            Ok(json!(ingest_files(&urls, &dir, &copy_err)))
        }
        "projectPDF" => {
            let p = state.resolve_file(&payload)?;
            let title = payload.get("name").and_then(|v| v.as_str()).ok_or_else(|| "Select a PDF.".to_string())?;
            let digest = payload.get("digest").and_then(|v| v.as_str()).ok_or_else(|| "Select a PDF.".to_string())?;
            if sha256_b64_file(&p)? != digest {
                return Err(state.tr("Source link changed. Import the file again."));
            }
            Ok(json!(state.receive_dropped_files(&window, vec![p], Some(title.to_string()))))
        }
        "batchCancel" | "batchCommit" | "batchRead" | "batchTeaching" | "batchCopy" => {
            let token = payload.get("token").and_then(|v| v.as_str()).unwrap_or("");
            let index = payload.get("index").and_then(|v| v.as_u64()).unwrap_or(usize::MAX as u64) as usize;
            let mut guard = state.batch.lock().unwrap();
            let job = guard.as_mut().filter(|j| j.token == token && !j.copying).ok_or_else(|| "File unavailable. Select the files again.".to_string())?;
            match op {
                "batchCancel" => {
                    job.discard();
                    *guard = None;
                    Ok(json!(true))
                }
                "batchCommit" => {
                    let raw = payload.get("raw").and_then(|v| v.as_str()).unwrap_or("");
                    state.workspace_save(raw)?;
                    job.staged.clear();
                    *guard = None;
                    Ok(json!(true))
                }
                "batchRead" => {
                    let u = job.take(index, true)?;
                    let txt = fs::read_to_string(&u).map_err(|_| "Choose a UTF-8 bibliography under 8 MB.".to_string())?;
                    if txt.len() > 8_000_000 {
                        return Err(state.tr("Choose a UTF-8 bibliography under 8 MB."));
                    }
                    Ok(json!(txt))
                }
                "batchTeaching" => {
                    let u = job.take(index, false)?;
                    let ext = u.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
                    let bytes = fs::read(&u).map_err(|_| "Choose a nonempty DOCX, TXT or Markdown file up to 24 MiB.".to_string())?;
                    if !["docx", "txt", "md"].contains(&ext.as_str()) || bytes.is_empty() || bytes.len() > 24 * 1024 * 1024 {
                        return Err(state.tr("Choose a nonempty DOCX, TXT or Markdown file up to 24 MiB."));
                    }
                    Ok(json!({
                        "name": u.file_stem().and_then(|s| s.to_str()).unwrap_or("file"),
                        "ext": ext,
                        "data": base64::engine::general_purpose::STANDARD.encode(bytes)
                    }))
                }
                "batchCopy" => {
                    let u = job.take(index, false)?;
                    let project = payload.get("project").and_then(|v| v.as_str()).unwrap_or("");
                    let dir = state.source_dir(project)?;
                    let known: HashSet<String> = payload
                        .get("known")
                        .and_then(|v| v.as_array())
                        .map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect())
                        .unwrap_or_default();
                    let msg = state.tr(": Copy failed. Check the format, permissions and available disk space.");
                    let row = ingest_files(&[u], &dir, &msg).remove(0);
                    if let Some(key) = row.get("id").and_then(|v| v.as_str()) {
                        if let Ok(dest) = asset_path(key, &dir) {
                            let dg = row.get("digest").and_then(|v| v.as_str()).unwrap_or("");
                            if known.contains(dg) {
                                let _ = fs::remove_file(&dest);
                                return Ok(json!({ "duplicate": true }));
                            }
                            job.staged.push(dest);
                        }
                    }
                    Ok(row)
                }
                _ => unreachable!(),
            }
        }
        "teachingText" => {
            let Some(u) = rfd::FileDialog::new()
                .set_title(&state.tr("Import teaching text"))
                .add_filter("Documents", &["docx", "md", "txt"])
                .pick_file()
            else {
                return Ok(json!(false));
            };
            let ext = u.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
            let bytes = fs::read(&u).map_err(|_| "Choose a nonempty DOCX, TXT or Markdown file up to 24 MiB.".to_string())?;
            if bytes.is_empty() || bytes.len() > 24 * 1024 * 1024 {
                return Err(state.tr("Choose a nonempty DOCX, TXT or Markdown file up to 24 MiB."));
            }
            Ok(json!({
                "name": u.file_stem().and_then(|s| s.to_str()).unwrap_or("file"),
                "ext": ext,
                "data": base64::engine::general_purpose::STANDARD.encode(bytes)
            }))
        }
        "readBibliography" => {
            let Some(u) = rfd::FileDialog::new()
                .set_title(&state.tr("Import references"))
                .add_filter("Bibliography", &["json", "bib", "ris"])
                .pick_file()
            else {
                return Ok(json!(false));
            };
            let ext = u.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
            let txt = fs::read_to_string(&u).map_err(|_| "Choose a UTF-8 bibliography under 8 MB.".to_string())?;
            if txt.len() > 8_000_000 {
                return Err(state.tr("Choose a UTF-8 bibliography under 8 MB."));
            }
            Ok(json!({ "text": txt, "ext": ext }))
        }
        "export" => {
            let ext = payload.get("ext").and_then(|v| v.as_str()).unwrap_or("");
            if !["docx", "md", "txt", "json", "bib", "ris", "xlsx"].contains(&ext) {
                return Err(state.tr("Shorten the draft and try again."));
            }
            let body = payload.get("body").and_then(|v| v.as_str()).unwrap_or("");
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(body)
                .map_err(|_| "Shorten the draft and try again.".to_string())?;
            if bytes.is_empty() {
                return Err(state.tr("Shorten the draft and try again."));
            }
            let clean_title: String = payload
                .get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("Draft")
                .chars()
                .filter(|c| !"/\\:\n\r*?\"<>|".contains(*c))
                .take(44)
                .collect();
            let filename = format!("{}-{}_V1.7.0.{ext}", shanghai_date(), clean_title);
            let Some(dst) = rfd::FileDialog::new()
                .set_file_name(&filename)
                .add_filter(ext, &[ext])
                .save_file()
            else {
                return Ok(json!(false));
            };
            atomic_write(&dst, &bytes).map_err(|_| "Export failed. Choose a writable folder.".to_string())?;
            Ok(json!(true))
        }
        "pinAttachment" => {
            let ext_path = payload.get("externalPath").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).ok_or_else(|| "External file not found. Check the Zotero storage folder.".to_string())?;
            let project = payload.get("project").and_then(|v| v.as_str()).unwrap_or("");
            let dir = state.source_dir(project)?;
            let copy_err = state.tr(": Copy failed. Check the format, permissions and available disk space.");
            let mut row = ingest_files(&[PathBuf::from(ext_path)], &dir, &copy_err).remove(0);
            if row.get("error").is_some() {
                return Err(row.get("error").and_then(|v| v.as_str()).unwrap_or("External file not found. Check the Zotero storage folder.").to_string());
            }
            if let Some(obj) = row.as_object_mut() {
                obj.insert("storage_mode".into(), json!("managed"));
            }
            Ok(row)
        }
        "zoteroDiscover" => {
            let ov = payload.get("dataDir").and_then(|v| v.as_str());
            Ok(zotero::discover(Some(&state.current_root()), ov))
        }
        "zoteroChooseDir" => {
            let Some(dir) = rfd::FileDialog::new()
                .set_title(&state.tr("Select Zotero data folder"))
                .pick_folder()
            else {
                return Ok(json!(false));
            };
            if !dir.join("zotero.sqlite").is_file() {
                return Err(state.tr("Cannot read the selected Zotero library. Check that zotero.sqlite exists and is readable."));
            }
            let p_str = dir.to_string_lossy().to_string();
            let _ = zotero::save_settings(&state.current_root(), HashMap::from([("zoteroDataDir".into(), p_str.clone())]));
            Ok(zotero::discover(Some(&state.current_root()), Some(&p_str)))
        }
        "zoteroPullPreview" => {
            let root = state.current_root();
            let dir = payload
                .get("dataDir")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .map(String::from)
                .unwrap_or_else(|| {
                    zotero::discover(Some(&root), None)
                        .get("dataDir")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string()
                });
            let base_att = payload.get("baseAttachmentPath").and_then(|v| v.as_str()).unwrap_or("");
            let col = payload.get("collection").and_then(|v| v.as_str()).unwrap_or("");
            let lim = payload.get("limit").and_then(|v| v.as_u64()).unwrap_or(500) as usize;
            zotero::pull_preview(&dir, base_att, col, lim)
        }
        "zoteroExportOutbox" => {
            let recs = payload.get("records").and_then(|v| v.as_array()).filter(|a| !a.is_empty()).ok_or_else(|| "Select at least one reference to export.".to_string())?;
            zotero::export_outbox(&state.current_root(), recs)
        }
        "obsidianChooseDir" => {
            let Some(dir) = rfd::FileDialog::new()
                .set_title(&state.tr("Select Obsidian sync subfolder"))
                .pick_folder()
            else {
                return Ok(json!(false));
            };
            markdown::validate_sync_folder(&dir)?;
            let p_str = dir.to_string_lossy().to_string();
            let _ = zotero::save_settings(&state.current_root(), HashMap::from([("obsidianSyncDir".into(), p_str.clone())]));
            Ok(json!({ "dir": p_str }))
        }
        "obsidianSync" => {
            let root = state.current_root();
            let saved = zotero::load_settings(&root);
            let dir_str = payload
                .get("dir")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .map(String::from)
                .or_else(|| saved.get("obsidianSyncDir").cloned())
                .ok_or_else(|| "Select a dedicated sync subfolder, not a vault root or managed archive folder.".to_string())?;
            let items = payload.get("items").and_then(|v| v.as_array()).cloned().unwrap_or_default();
            let dry_run = payload.get("dryRun").and_then(|v| v.as_bool()).unwrap_or(true);
            let bindings = {
                let guard = state.store.lock().unwrap();
                let store = guard.as_ref().ok_or_else(|| "Cannot synchronize the selected Markdown folder. Check folder permissions and try again.".to_string())?;
                store.load_external_bindings()?
            };
            let res = markdown::sync_directory(Path::new(&dir_str), &items, &bindings, dry_run)?;
            if !dry_run {
                if let Some(ub) = res.get("updatedBindings").and_then(|v| v.as_array()) {
                    if !ub.is_empty() {
                        let mut guard = state.store.lock().unwrap();
                        if let Some(store) = guard.as_mut() {
                            store.upsert_external_bindings(ub)?;
                        }
                    }
                }
            }
            Ok(res)
        }
        "legacyWorkspaces" => {
            let parent = state.base_folder.clone();
            let mut found = Vec::new();
            for name in ["Workspace", "Beta-15", "Preview-16", "Preview-15", "Independent-14"] {
                let dir = parent.join(name);
                if name == "Independent-14" {
                    if fs::metadata(dir.join("workspace.json")).map(|m| m.len() > 2).unwrap_or(false) {
                        found.push(json!({"id": name, "kind": "v14"}));
                    }
                } else if fs::metadata(dir.join(DB_FILE)).map(|m| m.len() > 0).unwrap_or(false) {
                    found.push(json!({"id": name, "kind": "sqlite"}));
                }
            }
            Ok(json!(found))
        }
        "importLegacy" => {
            let name = payload.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let ws = LegacyWorkspace::new(name, &state.base_folder, &state.current_root())?;
            ws.preview()
        }
        "commitLegacy" => {
            let name = payload.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let token = payload.get("token").and_then(|v| v.as_str()).unwrap_or("");
            let raw = payload.get("raw").and_then(|v| v.as_str()).unwrap_or("");
            let files: Vec<HashMap<String, String>> = payload
                .get("files")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let ws = LegacyWorkspace::new(name, &state.base_folder, &state.current_root())?;
            let job = ws.stage_files(token, &files)?;
            let copied = job.pending.len();
            let mut guard = state.store.lock().unwrap();
            let store = guard.as_mut().ok_or_else(|| "Import not committed. Check the workspace and free space, then retry.".to_string())?;
            let bk = store.checkpoint("merge", &[], &HashMap::new())?;
            job.commit(|| store.save(raw, false))?;
            *state.dirty.lock().unwrap() = false;
            Ok(json!({ "backup": bk, "copied": copied }))
        }
        "recycleList" => Ok(json!(RecoveryVault::new(state.current_root()).list()?)),
        "recycleRead" => {
            let key = payload.get("key").and_then(|v| v.as_str()).unwrap_or("");
            Ok(json!(RecoveryVault::new(state.current_root()).record(key)?))
        }
        "recycleCommit" => {
            let raw = payload.get("raw").and_then(|v| v.as_str()).unwrap_or("");
            let mut guard = state.store.lock().unwrap();
            let store = guard.as_mut().ok_or_else(|| INVALID_COPY.to_string())?;
            RecoveryVault::new(state.current_root()).restore_items(raw, store)?;
            Ok(json!(true))
        }
        "discardPreview" => {
            state.discard_preview();
            Ok(json!(true))
        }
        "workspaces" => {
            let mut names = Vec::new();
            let mut dates = serde_json::Map::new();
            if let Ok(rd) = fs::read_dir(&state.base_folder) {
                for ent in rd.flatten() {
                    let n = ent.file_name().to_string_lossy().to_string();
                    if let Ok(d) = AppState::select_root(&state.base_folder, &n) {
                        if d.join(DB_FILE).is_file() {
                            names.push(n.clone());
                            if let Ok(created) = fs::metadata(&d).and_then(|m| m.created()) {
                                if let Ok(dur) = created.duration_since(UNIX_EPOCH) {
                                    dates.insert(n, json!(dur.as_millis() as f64));
                                }
                            }
                        }
                    }
                }
            }
            names.sort();
            let cur = state
                .current_root()
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("Workspace-Safe")
                .to_string();
            Ok(json!({ "current": cur, "names": names, "dates": dates }))
        }
        "activateCopy" | "switchCopy" => {
            // Windows lock safety: drop active LibraryStore connection BEFORE moving/switching directories!
            {
                let mut sguard = state.store.lock().unwrap();
                *sguard = None;
            }
            let dir = if op == "activateCopy" {
                let staged = state.preview_dir.lock().unwrap().take().ok_or_else(|| INVALID_COPY.to_string())?;
                let target = AppState::select_root(&state.base_folder, &format!("Recovered-{}", Uuid::new_v4()))?;
                fs::rename(&staged, &target).map_err(|_| INVALID_COPY.to_string())?;
                target
            } else {
                let name = payload.get("name").and_then(|v| v.as_str()).unwrap_or("");
                let target = AppState::select_root(&state.base_folder, name)?;
                if !target.join(DB_FILE).is_file() {
                    return Err(state.tr(INVALID_COPY));
                }
                target
            };
            let dname = dir.file_name().and_then(|s| s.to_str()).unwrap_or("").to_string();
            atomic_write(&state.base_folder.join("active-safe.txt"), dname.as_bytes())?;
            *state.workspace_blocked.lock().unwrap() = true;
            Ok(json!(dname))
        }
        "backupCopy" | "previewBackup" | "previewPrevious" => {
            let exporting = op == "backupCopy";
            let prior = op == "previewPrevious";
            let selected = if prior {
                state.current_root()
            } else {
                let title = state.tr(if exporting { "Back up here" } else { "Check backup" });
                let Some(folder) = rfd::FileDialog::new().set_title(&title).pick_folder() else {
                    return Ok(json!(false));
                };
                folder
            };
            if exporting && selected.starts_with(&state.base_folder) {
                return Err(state.tr(INVALID_COPY));
            }
            state.discard_preview();
            let stage_parent = if exporting { &selected } else { &state.base_folder };
            let stage = ensure_private_dir(&stage_parent.join(format!(".ConField-stage-{}", Uuid::new_v4())))?;
            if exporting {
                let dest = selected.join(format!(
                    "ConField-{}-{}",
                    shanghai_stamp(),
                    &Uuid::new_v4().to_string()[..6]
                ));
                let bk_res: Res<Value> = (|| {
                    {
                        let guard = state.store.lock().unwrap();
                        let store = guard.as_ref().ok_or_else(|| INVALID_COPY.to_string())?;
                        store.validate()?;
                        store.backup_database(&stage.join(DB_FILE))?;
                    }
                    RecoveryVault::export_files(&stage, &state.current_root(), &dest)
                })();
                if bk_res.is_err() {
                    let _ = fs::remove_dir_all(&stage);
                }
                bk_res
            } else {
                let prep = RecoveryVault::prepare(&selected, &stage, prior);
                match prep {
                    Ok(raw) => {
                        *state.preview_dir.lock().unwrap() = Some(stage);
                        Ok(json!({
                            "raw": raw,
                            "name": selected.file_name().and_then(|s| s.to_str()).unwrap_or("")
                        }))
                    }
                    Err(e) => {
                        let _ = fs::remove_dir_all(&stage);
                        Err(e)
                    }
                }
            }
        }
        _ => Err("Unknown action. Reopen the workspace.".into()),
    };

    let _ = window.emit("confield:op-done", op);
    res.map_err(|e| state.tr(&e))
}
