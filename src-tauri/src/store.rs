use crate::util::{
    asset_path, canonical_json, ensure_private_dir, is_valid_uuid, now_ms, set_private_file_perms,
    sha256_b64_file, sha256_hex_str, shanghai_stamp, Obj, Res,
};
use rusqlite::{backup::Backup, params, Connection, OpenFlags};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use uuid::Uuid;

const PROBLEM: &str = "Cannot open or save the personal library. Back up the workspace and check disk space.";
const NEWER_PROBLEM: &str = "This workspace was created by a newer version of ConField. Update the app before opening it.";

pub struct LibraryStore {
    pub root: PathBuf,
    conn: Connection,
    checked_empty: bool,
}

impl LibraryStore {
    pub const FORMAT: i64 = 6;

    pub fn open(root: &Path) -> Res<Self> {
        ensure_private_dir(root)?;
        let file = root.join("ConField.sqlite");
        if file.exists() {
            if let Ok(m) = fs::symlink_metadata(&file) {
                if m.file_type().is_symlink() {
                    return Err(PROBLEM.into());
                }
            }
        } else {
            for name in [
                "Sources",
                "材料",
                "Backups",
                "previous.json",
                "ConField.sqlite-wal",
                "ConField.sqlite-journal",
            ] {
                if root.join(name).exists() {
                    return Err(PROBLEM.into());
                }
            }
        }
        let conn = Connection::open_with_flags(
            &file,
            OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_CREATE,
        )
        .map_err(|_| PROBLEM.to_string())?;
        set_private_file_perms(&file);
        conn.execute_batch("PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL;")
            .map_err(|_| PROBLEM.to_string())?;
        let version: i64 = conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .map_err(|_| PROBLEM.to_string())?;
        if version > Self::FORMAT {
            return Err(NEWER_PROBLEM.into());
        }
        let mut store = Self {
            root: root.to_path_buf(),
            conn,
            checked_empty: false,
        };
        if version == 0 {
            store.init_fresh()?;
        } else if version == 1 || version == 2 {
            store.migrate_from_v1_v2(version)?;
        } else if version != Self::FORMAT {
            store.migrate_to_v6(version)?;
        }
        Ok(store)
    }

    fn init_fresh(&mut self) -> Res<()> {
        let tx = self.conn.transaction().map_err(|_| PROBLEM.to_string())?;
        let stmts = [
            "CREATE TABLE preferences(id INTEGER PRIMARY KEY, body TEXT NOT NULL)",
            "CREATE TABLE projects(id TEXT PRIMARY KEY, body TEXT NOT NULL, ord INTEGER)",
            "CREATE TABLE drafts(id TEXT PRIMARY KEY, project TEXT REFERENCES projects(id), body TEXT NOT NULL, ord INTEGER)",
            "CREATE TABLE entries(id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, revision INTEGER NOT NULL)",
            "CREATE TABLE revisions(entry TEXT REFERENCES entries(id), n INTEGER, body TEXT NOT NULL, PRIMARY KEY(entry,n))",
            "CREATE TABLE links(project TEXT REFERENCES projects(id), entry TEXT REFERENCES entries(id), PRIMARY KEY(project,entry))",
            "CREATE TABLE attachments(id TEXT PRIMARY KEY, entry TEXT REFERENCES entries(id), digest TEXT NOT NULL, body TEXT NOT NULL)",
            "CREATE VIRTUAL TABLE search_index USING fts5(entry UNINDEXED, attachment UNINDEXED, page UNINDEXED, content, tokenize='unicode61')",
            "CREATE TABLE profile_fields(field_id TEXT PRIMARY KEY, value TEXT NOT NULL, provenance TEXT NOT NULL, confirmed_at INTEGER NOT NULL)",
            "CREATE TABLE courses(id TEXT PRIMARY KEY, body TEXT NOT NULL, ord INTEGER NOT NULL)",
            "CREATE TABLE offerings(id TEXT PRIMARY KEY, course TEXT NOT NULL REFERENCES courses(id), body TEXT NOT NULL, ord INTEGER NOT NULL)",
            "CREATE TABLE lessons(id TEXT PRIMARY KEY, offering TEXT NOT NULL REFERENCES offerings(id), body TEXT NOT NULL, ord INTEGER NOT NULL)",
            "CREATE TABLE teaching_links(offering TEXT NOT NULL REFERENCES offerings(id), lesson TEXT NOT NULL, entry TEXT NOT NULL REFERENCES entries(id), role TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(offering,lesson,entry,role))",
            "CREATE INDEX lessons_by_offering ON lessons(offering,ord)",
            "CREATE INDEX terms_by_course ON offerings(course,ord)",
            "CREATE TABLE external_bindings(id TEXT PRIMARY KEY, entry_id TEXT NOT NULL, provider TEXT NOT NULL, library_id TEXT NOT NULL, remote_key TEXT NOT NULL, citekey TEXT NOT NULL DEFAULT '', remote_version INTEGER NOT NULL DEFAULT 0, local_hash TEXT NOT NULL DEFAULT '', remote_hash TEXT NOT NULL DEFAULT '', base_hash TEXT NOT NULL DEFAULT '', sync_state TEXT NOT NULL DEFAULT 'synced', synced_at INTEGER NOT NULL DEFAULT 0)",
            "CREATE INDEX idx_external_bindings_entry ON external_bindings(entry_id)",
            "CREATE INDEX idx_external_bindings_provider ON external_bindings(provider, remote_key)",
            "CREATE TABLE compiled_cards(card_id TEXT PRIMARY KEY, domain TEXT NOT NULL, card_type TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft', verification_tier TEXT NOT NULL DEFAULT 'T2', formal_state_boundary TEXT NOT NULL DEFAULT 'personal_working_note', body_md TEXT NOT NULL, source_refs TEXT NOT NULL DEFAULT '[]', source_hashes TEXT NOT NULL DEFAULT '{}', updated_at INTEGER NOT NULL)",
            "CREATE TABLE page_offset_receipts(attachment_id TEXT PRIMARY KEY, entry_id TEXT NOT NULL, edition_label TEXT NOT NULL DEFAULT '', printed_page_offset INTEGER NOT NULL DEFAULT 0, sample_pdf_page INTEGER NOT NULL DEFAULT 1, sample_printed_page TEXT NOT NULL DEFAULT '', verified_at INTEGER NOT NULL DEFAULT 0)",
        ];
        for s in stmts {
            tx.execute(s, []).map_err(|_| PROBLEM.to_string())?;
        }
        tx.execute(&format!("PRAGMA user_version={}", Self::FORMAT), [])
            .map_err(|_| PROBLEM.to_string())?;
        tx.commit().map_err(|_| PROBLEM.to_string())?;
        Ok(())
    }

    pub fn backup_database(&self, dest: &Path) -> Res<()> {
        let mut dst_conn = Connection::open(dest).map_err(|_| PROBLEM.to_string())?;
        set_private_file_perms(dest);
        {
            let bk = Backup::new(&self.conn, &mut dst_conn).map_err(|_| PROBLEM.to_string())?;
            bk.run_to_completion(100, Duration::from_millis(5), None)
                .map_err(|_| PROBLEM.to_string())?;
        }
        Ok(())
    }

    fn create_v6_tables_in_tx(tx: &rusqlite::Transaction) -> Res<()> {
        let stmts = [
            "CREATE TABLE IF NOT EXISTS external_bindings(id TEXT PRIMARY KEY, entry_id TEXT NOT NULL, provider TEXT NOT NULL, library_id TEXT NOT NULL, remote_key TEXT NOT NULL, citekey TEXT NOT NULL DEFAULT '', remote_version INTEGER NOT NULL DEFAULT 0, local_hash TEXT NOT NULL DEFAULT '', remote_hash TEXT NOT NULL DEFAULT '', base_hash TEXT NOT NULL DEFAULT '', sync_state TEXT NOT NULL DEFAULT 'synced', synced_at INTEGER NOT NULL DEFAULT 0)",
            "CREATE INDEX IF NOT EXISTS idx_external_bindings_entry ON external_bindings(entry_id)",
            "CREATE INDEX IF NOT EXISTS idx_external_bindings_provider ON external_bindings(provider, remote_key)",
            "CREATE TABLE IF NOT EXISTS compiled_cards(card_id TEXT PRIMARY KEY, domain TEXT NOT NULL, card_type TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft', verification_tier TEXT NOT NULL DEFAULT 'T2', formal_state_boundary TEXT NOT NULL DEFAULT 'personal_working_note', body_md TEXT NOT NULL, source_refs TEXT NOT NULL DEFAULT '[]', source_hashes TEXT NOT NULL DEFAULT '{}', updated_at INTEGER NOT NULL)",
            "CREATE TABLE IF NOT EXISTS page_offset_receipts(attachment_id TEXT PRIMARY KEY, entry_id TEXT NOT NULL, edition_label TEXT NOT NULL DEFAULT '', printed_page_offset INTEGER NOT NULL DEFAULT 0, sample_pdf_page INTEGER NOT NULL DEFAULT 1, sample_printed_page TEXT NOT NULL DEFAULT '', verified_at INTEGER NOT NULL DEFAULT 0)",
        ];
        for s in stmts {
            tx.execute(s, []).map_err(|_| PROBLEM.to_string())?;
        }
        Ok(())
    }

    fn migrate_from_v1_v2(&mut self, version: i64) -> Res<()> {
        let backups = ensure_private_dir(&self.root.join("Backups"))?;
        let bk_path = backups.join(format!(
            "ConField-schema{version}-{}-{}.sqlite",
            shanghai_stamp(),
            &Uuid::new_v4().to_string()[..6]
        ));
        self.backup_database(&bk_path)?;
        let mut tables = vec!["preferences", "projects", "drafts", "entries", "revisions", "links", "attachments"];
        if version == 2 {
            tables.push("profile_fields");
        }
        let mut before = HashMap::new();
        for t in &tables {
            let n: i64 = self
                .conn
                .query_row(&format!("SELECT count(*) FROM {t}"), [], |r| r.get(0))
                .unwrap_or(0);
            before.insert(*t, n);
        }
        let tx = self.conn.transaction().map_err(|_| PROBLEM.to_string())?;
        if version == 1 {
            tx.execute(
                "CREATE TABLE IF NOT EXISTS profile_fields(field_id TEXT PRIMARY KEY, value TEXT NOT NULL, provenance TEXT NOT NULL, confirmed_at INTEGER NOT NULL)",
                [],
            )
            .map_err(|_| PROBLEM.to_string())?;
        }
        for s in [
            "CREATE TABLE IF NOT EXISTS courses(id TEXT PRIMARY KEY, body TEXT NOT NULL, ord INTEGER NOT NULL)",
            "CREATE TABLE IF NOT EXISTS offerings(id TEXT PRIMARY KEY, course TEXT NOT NULL REFERENCES courses(id), body TEXT NOT NULL, ord INTEGER NOT NULL)",
            "CREATE TABLE IF NOT EXISTS lessons(id TEXT PRIMARY KEY, offering TEXT NOT NULL REFERENCES offerings(id), body TEXT NOT NULL, ord INTEGER NOT NULL)",
            "CREATE TABLE IF NOT EXISTS teaching_links(offering TEXT NOT NULL REFERENCES offerings(id), lesson TEXT NOT NULL, entry TEXT NOT NULL REFERENCES entries(id), role TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(offering,lesson,entry,role))",
            "CREATE INDEX IF NOT EXISTS lessons_by_offering ON lessons(offering,ord)",
            "CREATE INDEX IF NOT EXISTS terms_by_course ON offerings(course,ord)",
        ] {
            tx.execute(s, []).map_err(|_| PROBLEM.to_string())?;
        }
        Self::create_v6_tables_in_tx(&tx)?;
        if let Ok(raw_pref) = tx.query_row::<String, _, _>("SELECT body FROM preferences WHERE id=1", [], |r| r.get(0)) {
            if let Ok(mut pref) = serde_json::from_str::<Obj>(&raw_pref) {
                if pref.get("schema").and_then(|v| v.as_str()) == Some("confield15") {
                    pref.insert("schema".into(), Value::String("confield16".into()));
                    let enc = canonical_json(&Value::Object(pref))?;
                    tx.execute("UPDATE preferences SET body=?1 WHERE id=1", [enc])
                        .map_err(|_| PROBLEM.to_string())?;
                }
            }
        }
        tx.execute(&format!("PRAGMA user_version={}", Self::FORMAT), [])
            .map_err(|_| PROBLEM.to_string())?;
        let ic: String = tx.query_row("PRAGMA integrity_check", [], |r| r.get(0)).map_err(|_| PROBLEM.to_string())?;
        if ic != "ok" {
            return Err(PROBLEM.into());
        }
        let mut fk = tx.prepare("PRAGMA foreign_key_check").map_err(|_| PROBLEM.to_string())?;
        if fk.exists([]).map_err(|_| PROBLEM.to_string())? {
            return Err(PROBLEM.into());
        }
        drop(fk);
        for (t, expected) in before {
            let after: i64 = tx
                .query_row(&format!("SELECT count(*) FROM {t}"), [], |r| r.get(0))
                .map_err(|_| PROBLEM.to_string())?;
            if after != expected {
                return Err(PROBLEM.into());
            }
        }
        tx.commit().map_err(|_| PROBLEM.to_string())?;
        Ok(())
    }

    fn migrate_to_v6(&mut self, version: i64) -> Res<()> {
        self.validate()?;
        let backups = ensure_private_dir(&self.root.join("Backups"))?;
        let bk_path = backups.join(format!(
            "ConField-schema{version}-{}-{}.sqlite",
            shanghai_stamp(),
            &Uuid::new_v4().to_string()[..6]
        ));
        self.backup_database(&bk_path)?;
        let tables = [
            "preferences", "projects", "drafts", "entries", "revisions", "links",
            "attachments", "profile_fields", "courses", "offerings", "lessons", "teaching_links",
        ];
        let mut before = HashMap::new();
        for t in tables {
            let n: i64 = self
                .conn
                .query_row(&format!("SELECT count(*) FROM {t}"), [], |r| r.get(0))
                .unwrap_or(0);
            before.insert(t, n);
        }
        let tx = self.conn.transaction().map_err(|_| PROBLEM.to_string())?;
        Self::create_v6_tables_in_tx(&tx)?;
        tx.execute(&format!("PRAGMA user_version={}", Self::FORMAT), [])
            .map_err(|_| PROBLEM.to_string())?;
        let ic: String = tx.query_row("PRAGMA integrity_check", [], |r| r.get(0)).map_err(|_| PROBLEM.to_string())?;
        if ic != "ok" {
            return Err(PROBLEM.into());
        }
        let mut fk = tx.prepare("PRAGMA foreign_key_check").map_err(|_| PROBLEM.to_string())?;
        if fk.exists([]).map_err(|_| PROBLEM.to_string())? {
            return Err(PROBLEM.into());
        }
        drop(fk);
        for (t, expected) in before {
            let after: i64 = tx
                .query_row(&format!("SELECT count(*) FROM {t}"), [], |r| r.get(0))
                .map_err(|_| PROBLEM.to_string())?;
            if after != expected {
                return Err(PROBLEM.into());
            }
        }
        tx.commit().map_err(|_| PROBLEM.to_string())?;
        Ok(())
    }

    pub fn validate(&self) -> Res<()> {
        let ic: String = self
            .conn
            .query_row("PRAGMA integrity_check", [], |r| r.get(0))
            .map_err(|_| PROBLEM.to_string())?;
        if ic != "ok" {
            return Err(PROBLEM.into());
        }
        let mut fk = self.conn.prepare("PRAGMA foreign_key_check").map_err(|_| PROBLEM.to_string())?;
        if fk.exists([]).map_err(|_| PROBLEM.to_string())? {
            return Err(PROBLEM.into());
        }
        Ok(())
    }

    fn header(&mut self) -> Res<Option<Obj>> {
        if let Ok(raw) = self
            .conn
            .query_row::<String, _, _>("SELECT body FROM preferences WHERE id=1", [], |r| r.get(0))
        {
            let obj: Obj = serde_json::from_str(&raw).map_err(|_| PROBLEM.to_string())?;
            let schema = obj.get("schema").and_then(|v| v.as_str()).unwrap_or("");
            if schema != "confield15" && schema != "confield16" {
                return Err(PROBLEM.into());
            }
            return Ok(Some(obj));
        }
        for table in [
            "projects", "drafts", "entries", "attachments", "revisions", "profile_fields",
            "courses", "offerings", "lessons", "links", "teaching_links", "search_index",
            "preferences", "external_bindings", "compiled_cards", "page_offset_receipts",
        ] {
            let exists: bool = self
                .conn
                .prepare(&format!("SELECT 1 FROM {table} LIMIT 1"))
                .and_then(|mut s| s.exists([]))
                .map_err(|_| PROBLEM.to_string())?;
            if exists {
                return Err(PROBLEM.into());
            }
        }
        if self.checked_empty {
            return Ok(None);
        }
        for name in ["Sources", "材料", "previous.json", "Backups"] {
            let p = self.root.join(name);
            if p.exists() {
                if name == "Sources" || name == "材料" {
                    let is_empty = fs::read_dir(&p)
                        .map(|mut d| d.next().is_none())
                        .unwrap_or(false);
                    if is_empty {
                        continue;
                    }
                }
                if name == "Backups" {
                    let ok = fs::read_dir(&p)
                        .map(|rd| {
                            rd.filter_map(|e| e.ok()).all(|e| {
                                let n = e.file_name().to_string_lossy().to_string();
                                n.contains("-merge-") || n.starts_with("ConField-schema")
                            })
                        })
                        .unwrap_or(false);
                    if ok {
                        continue;
                    }
                }
                return Err(PROBLEM.into());
            }
        }
        self.checked_empty = true;
        Ok(None)
    }

    pub fn load(&mut self) -> Res<String> {
        let Some(mut obj) = self.header()? else {
            return Ok(String::new());
        };
        if obj.get("schema").and_then(|v| v.as_str()) == Some("confield15") {
            obj.insert("schema".into(), Value::String("confield16".into()));
        }
        let mut profile = Obj::new();
        {
            let mut st = self
                .conn
                .prepare("SELECT field_id,value,provenance,confirmed_at FROM profile_fields")
                .map_err(|_| PROBLEM.to_string())?;
            let rows = st
                .query_map([], |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, String>(2)?,
                        r.get::<_, i64>(3)?,
                    ))
                })
                .map_err(|_| PROBLEM.to_string())?;
            for row in rows {
                let (k, v, src, c) = row.map_err(|_| PROBLEM.to_string())?;
                profile.insert(k, json!({"value": v, "source": src, "confirmed": c}));
            }
        }
        obj.insert("profile".into(), Value::Object(profile));

        // Courses
        let mut courses = Vec::new();
        {
            let mut st = self
                .conn
                .prepare("SELECT id,body FROM courses ORDER BY ord")
                .map_err(|_| PROBLEM.to_string())?;
            let c_rows: Vec<(String, String)> = st
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
                .map_err(|_| PROBLEM.to_string())?
                .collect::<Result<_, _>>()
                .map_err(|_| PROBLEM.to_string())?;
            for (cid, cbody) in c_rows {
                let mut c: Obj = serde_json::from_str(&cbody).map_err(|_| PROBLEM.to_string())?;
                let mut ts = self
                    .conn
                    .prepare("SELECT id,body FROM offerings WHERE course=?1 ORDER BY ord")
                    .map_err(|_| PROBLEM.to_string())?;
                let t_rows: Vec<(String, String)> = ts
                    .query_map([&cid], |r| Ok((r.get(0)?, r.get(1)?)))
                    .map_err(|_| PROBLEM.to_string())?
                    .collect::<Result<_, _>>()
                    .map_err(|_| PROBLEM.to_string())?;
                let mut terms = Vec::new();
                for (tid, tbody) in t_rows {
                    let mut t: Obj = serde_json::from_str(&tbody).map_err(|_| PROBLEM.to_string())?;
                    let lessons = self.query_json_col("SELECT body FROM lessons WHERE offering=?1 ORDER BY ord", &tid)?;
                    let links = self.query_json_col("SELECT body FROM teaching_links WHERE offering=?1 ORDER BY rowid", &tid)?;
                    t.insert("lessons".into(), Value::Array(lessons));
                    t.insert("links".into(), Value::Array(links));
                    terms.push(Value::Object(t));
                }
                c.insert("terms".into(), Value::Array(terms));
                courses.push(Value::Object(c));
            }
        }
        obj.insert("courses".into(), Value::Array(courses));

        // Entries
        let entries = self.query_json_no_arg("SELECT body FROM entries ORDER BY rowid DESC")?;
        obj.insert("entries".into(), Value::Array(entries));

        // Projects
        let mut projects = Vec::new();
        {
            let mut st = self
                .conn
                .prepare("SELECT id,body FROM projects ORDER BY ord")
                .map_err(|_| PROBLEM.to_string())?;
            let p_rows: Vec<(String, String)> = st
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
                .map_err(|_| PROBLEM.to_string())?
                .collect::<Result<_, _>>()
                .map_err(|_| PROBLEM.to_string())?;
            for (pid, pbody) in p_rows {
                let mut p: Obj = serde_json::from_str(&pbody).map_err(|_| PROBLEM.to_string())?;
                let docs = self.query_json_col("SELECT body FROM drafts WHERE project=?1 ORDER BY ord", &pid)?;
                let mut ps = self
                    .conn
                    .prepare("SELECT entry FROM links WHERE project=?1 ORDER BY rowid")
                    .map_err(|_| PROBLEM.to_string())?;
                let pins: Vec<Value> = ps
                    .query_map([&pid], |r| r.get::<_, String>(0))
                    .map_err(|_| PROBLEM.to_string())?
                    .collect::<Result<Vec<_>, _>>()
                    .map_err(|_| PROBLEM.to_string())?
                    .into_iter()
                    .map(Value::String)
                    .collect();
                p.insert("docs".into(), Value::Array(docs));
                p.insert("pins".into(), Value::Array(pins));
                projects.push(Value::Object(p));
            }
        }
        obj.insert("projects".into(), Value::Array(projects));

        obj.insert("externalBindings".into(), Value::Array(self.load_external_bindings()?));
        obj.insert("compiledCards".into(), Value::Array(self.load_compiled_cards()?));
        obj.insert("pageOffsets".into(), Value::Array(self.load_page_offsets()?));
        canonical_json(&Value::Object(obj))
    }

    fn query_json_col(&self, sql: &str, arg: &str) -> Res<Vec<Value>> {
        let mut st = self.conn.prepare(sql).map_err(|_| PROBLEM.to_string())?;
        let rows: Vec<String> = st
            .query_map([arg], |r| r.get(0))
            .map_err(|_| PROBLEM.to_string())?
            .collect::<Result<_, _>>()
            .map_err(|_| PROBLEM.to_string())?;
        rows.into_iter()
            .map(|s| serde_json::from_str(&s).map_err(|_| PROBLEM.to_string()))
            .collect()
    }

    fn query_json_no_arg(&self, sql: &str) -> Res<Vec<Value>> {
        let mut st = self.conn.prepare(sql).map_err(|_| PROBLEM.to_string())?;
        let rows: Vec<String> = st
            .query_map([], |r| r.get(0))
            .map_err(|_| PROBLEM.to_string())?
            .collect::<Result<_, _>>()
            .map_err(|_| PROBLEM.to_string())?;
        rows.into_iter()
            .map(|s| serde_json::from_str(&s).map_err(|_| PROBLEM.to_string()))
            .collect()
    }

    pub fn load_external_bindings(&self) -> Res<Vec<Value>> {
        let mut st = self
            .conn
            .prepare("SELECT id,entry_id,provider,library_id,remote_key,citekey,remote_version,local_hash,remote_hash,base_hash,sync_state,synced_at FROM external_bindings ORDER BY synced_at DESC")
            .map_err(|_| PROBLEM.to_string())?;
        let rows = st
            .query_map([], |r| {
                Ok(json!({
                    "id": r.get::<_, String>(0)?,
                    "entry_id": r.get::<_, String>(1)?,
                    "provider": r.get::<_, String>(2)?,
                    "library_id": r.get::<_, String>(3)?,
                    "remote_key": r.get::<_, String>(4)?,
                    "citekey": r.get::<_, String>(5)?,
                    "remote_version": r.get::<_, i64>(6)?,
                    "local_hash": r.get::<_, String>(7)?,
                    "remote_hash": r.get::<_, String>(8)?,
                    "base_hash": r.get::<_, String>(9)?,
                    "sync_state": r.get::<_, String>(10)?,
                    "synced_at": r.get::<_, i64>(11)?,
                }))
            })
            .map_err(|_| PROBLEM.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|_| PROBLEM.to_string())
    }

    pub fn load_compiled_cards(&self) -> Res<Vec<Value>> {
        let mut st = self
            .conn
            .prepare("SELECT card_id,domain,card_type,title,status,verification_tier,formal_state_boundary,body_md,source_refs,source_hashes,updated_at FROM compiled_cards ORDER BY updated_at DESC")
            .map_err(|_| PROBLEM.to_string())?;
        let rows = st
            .query_map([], |r| {
                let refs_s: String = r.get(8)?;
                let hashes_s: String = r.get(9)?;
                let refs: Value = serde_json::from_str(&refs_s).unwrap_or_else(|_| json!([]));
                let hashes: Value = serde_json::from_str(&hashes_s).unwrap_or_else(|_| json!({}));
                Ok(json!({
                    "card_id": r.get::<_, String>(0)?,
                    "domain": r.get::<_, String>(1)?,
                    "card_type": r.get::<_, String>(2)?,
                    "title": r.get::<_, String>(3)?,
                    "status": r.get::<_, String>(4)?,
                    "verification_tier": r.get::<_, String>(5)?,
                    "formal_state_boundary": r.get::<_, String>(6)?,
                    "body_md": r.get::<_, String>(7)?,
                    "source_refs": refs,
                    "source_hashes": hashes,
                    "updated_at": r.get::<_, i64>(10)?,
                }))
            })
            .map_err(|_| PROBLEM.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|_| PROBLEM.to_string())
    }

    pub fn load_page_offsets(&self) -> Res<Vec<Value>> {
        let mut st = self
            .conn
            .prepare("SELECT attachment_id,entry_id,edition_label,printed_page_offset,sample_pdf_page,sample_printed_page,verified_at FROM page_offset_receipts ORDER BY verified_at DESC")
            .map_err(|_| PROBLEM.to_string())?;
        let rows = st
            .query_map([], |r| {
                Ok(json!({
                    "attachment_id": r.get::<_, String>(0)?,
                    "entry_id": r.get::<_, String>(1)?,
                    "edition_label": r.get::<_, String>(2)?,
                    "printed_page_offset": r.get::<_, i64>(3)?,
                    "sample_pdf_page": r.get::<_, i64>(4)?,
                    "sample_printed_page": r.get::<_, String>(5)?,
                    "verified_at": r.get::<_, i64>(6)?,
                }))
            })
            .map_err(|_| PROBLEM.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|_| PROBLEM.to_string())
    }

    pub fn save(&mut self, raw: &str, removing: bool) -> Res<()> {
        let mut obj: Obj = serde_json::from_str(raw).map_err(|_| PROBLEM.to_string())?;
        let incoming_bindings = obj.remove("externalBindings").and_then(|v| v.as_array().cloned());
        let incoming_cards = obj.remove("compiledCards").and_then(|v| v.as_array().cloned());
        let incoming_offsets = obj.remove("pageOffsets").and_then(|v| v.as_array().cloned());
        if obj.get("schema").and_then(|v| v.as_str()) != Some("confield16") {
            return Err(PROBLEM.into());
        }
        let projects = obj.remove("projects").and_then(|v| v.as_array().cloned()).ok_or_else(|| PROBLEM.to_string())?;
        let entries = obj.remove("entries").and_then(|v| v.as_array().cloned()).ok_or_else(|| PROBLEM.to_string())?;
        let courses = obj.remove("courses").and_then(|v| v.as_array().cloned()).ok_or_else(|| PROBLEM.to_string())?;

        let mut removed_files: Vec<(String, String)> = Vec::new();
        let mut removed_dirs: Vec<String> = Vec::new();
        let tx = self.conn.transaction().map_err(|_| PROBLEM.to_string())?;

        if let Ok(pref_raw) = tx.query_row::<String, _, _>("SELECT body FROM preferences WHERE id=1", [], |r| r.get(0)) {
            let cur: Obj = serde_json::from_str(&pref_raw).map_err(|_| PROBLEM.to_string())?;
            if cur.get("schema").and_then(|v| v.as_str()) != Some("confield16") {
                return Err(PROBLEM.into());
            }
        } else {
            for t in ["projects", "entries", "courses", "drafts", "attachments", "profile_fields"] {
                let exists: bool = tx
                    .prepare(&format!("SELECT 1 FROM {t} LIMIT 1"))
                    .and_then(|mut s| s.exists([]))
                    .map_err(|_| PROBLEM.to_string())?;
                if exists {
                    return Err(PROBLEM.into());
                }
            }
        }
        self.checked_empty = false;

        if let Some(Value::Object(profile)) = obj.remove("profile") {
            for field in ["teacher.name", "teacher.institution", "teacher.department", "teacher.position", "teacher.interests"] {
                if let Some(Value::Object(f)) = profile.get(field) {
                    if let (Some(val), Some(conf)) = (
                        f.get("value").and_then(|v| v.as_str()),
                        f.get("confirmed").and_then(|v| v.as_i64()),
                    ) {
                        tx.execute(
                            "INSERT OR REPLACE INTO profile_fields VALUES(?1,?2,'manual',?3)",
                            params![field, val, conf],
                        )
                        .map_err(|_| PROBLEM.to_string())?;
                    }
                }
            }
        }
        tx.execute(
            "INSERT OR REPLACE INTO preferences VALUES(1,?1)",
            [canonical_json(&Value::Object(obj))?],
        )
        .map_err(|_| PROBLEM.to_string())?;

        let mut live_entries = HashSet::new();
        for e in &entries {
            let id = e.get("id").and_then(|v| v.as_str()).filter(|s| is_valid_uuid(s)).ok_or_else(|| PROBLEM.to_string())?;
            let kind = e.get("kind").and_then(|v| v.as_str()).ok_or_else(|| PROBLEM.to_string())?;
            if !["reference", "note", "teaching", "policy"].contains(&kind) || !live_entries.insert(id.to_string()) {
                return Err(PROBLEM.into());
            }
            let title = e.get("title").and_then(|v| v.as_str()).ok_or_else(|| PROBLEM.to_string())?;
            let enc = canonical_json(e)?;
            let existing: Option<String> = tx
                .query_row("SELECT body FROM entries WHERE id=?1", [id], |r| r.get(0))
                .ok();
            let unchanged = existing.as_deref() == Some(enc.as_str());
            if !unchanged {
                tx.execute(
                    "INSERT INTO entries VALUES(?1,?2,?3,?4,1) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,title=excluded.title,body=excluded.body,revision=revision+1",
                    params![id, kind, title, enc],
                )
                .map_err(|_| PROBLEM.to_string())?;
                tx.execute(
                    "INSERT INTO revisions SELECT id,revision,body FROM entries WHERE id=?1",
                    [id],
                )
                .map_err(|_| PROBLEM.to_string())?;
            }
            let mut live_files = HashSet::new();
            if let Some(files) = e.get("files").and_then(|v| v.as_array()) {
                for f in files {
                    let key = f.get("id").and_then(|v| v.as_str()).ok_or_else(|| PROBLEM.to_string())?;
                    let sha = f.get("digest").and_then(|v| v.as_str()).ok_or_else(|| PROBLEM.to_string())?;
                    live_files.insert(key.to_string());
                    if !unchanged {
                        tx.execute(
                            "INSERT OR IGNORE INTO attachments VALUES(?1,?2,?3,?4)",
                            params![key, id, sha, canonical_json(f)?],
                        )
                        .map_err(|_| PROBLEM.to_string())?;
                    }
                }
            }
            let existing_atts: Vec<String> = tx
                .prepare("SELECT id FROM attachments WHERE entry=?1")
                .and_then(|mut s| s.query_map([id], |r| r.get(0))?.collect())
                .map_err(|_| PROBLEM.to_string())?;
            for att in existing_atts {
                if !live_files.contains(&att) {
                    if !removing {
                        return Err(PROBLEM.into());
                    }
                    tx.execute("DELETE FROM search_index WHERE entry=?1 AND attachment=?2", params![id, att])
                        .map_err(|_| PROBLEM.to_string())?;
                    tx.execute("DELETE FROM attachments WHERE id=?1 AND entry=?2", params![att, id])
                        .map_err(|_| PROBLEM.to_string())?;
                    removed_files.push((id.to_string(), att));
                }
            }
            if !unchanged {
                tx.execute("DELETE FROM search_index WHERE entry=?1 AND attachment=''", [id])
                    .map_err(|_| PROBLEM.to_string())?;
                let text = ["title", "tags", "folder", "body", "search", "date", "issuer"]
                    .iter()
                    .filter_map(|k| e.get(*k).and_then(|v| v.as_str()))
                    .collect::<Vec<_>>()
                    .join("\n");
                tx.execute("INSERT INTO search_index VALUES(?1,'',0,?2)", params![id, text])
                    .map_err(|_| PROBLEM.to_string())?;
            }
        }

        // Save courses
        Self::save_courses_in_tx(&tx, &courses, &live_entries, removing)?;

        // Save projects
        let mut live_projects = HashSet::new();
        let mut all_drafts = HashSet::new();
        for (idx, p_val) in projects.iter().enumerate() {
            let mut p = p_val.as_object().cloned().ok_or_else(|| PROBLEM.to_string())?;
            let id = p.get("id").and_then(|v| v.as_str()).filter(|s| is_valid_uuid(s)).ok_or_else(|| PROBLEM.to_string())?.to_string();
            if live_entries.contains(&id) || !live_projects.insert(id.clone()) {
                return Err(PROBLEM.into());
            }
            let drafts = p.remove("docs").and_then(|v| v.as_array().cloned()).ok_or_else(|| PROBLEM.to_string())?;
            let pins: Vec<String> = p
                .remove("pins")
                .and_then(|v| v.as_array().cloned())
                .unwrap_or_default()
                .into_iter()
                .filter_map(|v| v.as_str().map(String::from))
                .filter(|pin| live_entries.contains(pin))
                .collect();
            tx.execute(
                "INSERT INTO projects VALUES(?1,?2,?3) ON CONFLICT(id) DO UPDATE SET body=excluded.body,ord=excluded.ord",
                params![id, canonical_json(&Value::Object(p))?, idx as i64],
            )
            .map_err(|_| PROBLEM.to_string())?;
            tx.execute("DELETE FROM links WHERE project=?1", [&id]).map_err(|_| PROBLEM.to_string())?;
            let mut seen_pins = HashSet::new();
            for pin in pins {
                if seen_pins.insert(pin.clone()) {
                    tx.execute("INSERT INTO links VALUES(?1,?2)", params![id, pin])
                        .map_err(|_| PROBLEM.to_string())?;
                }
            }
            let mut live_drafts = HashSet::new();
            for (di, d) in drafts.iter().enumerate() {
                let did = d.get("id").and_then(|v| v.as_str()).filter(|s| is_valid_uuid(s)).ok_or_else(|| PROBLEM.to_string())?;
                if !all_drafts.insert(did.to_string()) || !live_drafts.insert(did.to_string()) {
                    return Err(PROBLEM.into());
                }
                tx.execute(
                    "INSERT INTO drafts VALUES(?1,?2,?3,?4) ON CONFLICT(id) DO UPDATE SET body=excluded.body,ord=excluded.ord WHERE body!=excluded.body OR ord!=excluded.ord",
                    params![did, id, canonical_json(d)?, di as i64],
                )
                .map_err(|_| PROBLEM.to_string())?;
            }
            let existing_drafts: Vec<String> = tx
                .prepare("SELECT id FROM drafts WHERE project=?1")
                .and_then(|mut s| s.query_map([&id], |r| r.get(0))?.collect())
                .map_err(|_| PROBLEM.to_string())?;
            for d in existing_drafts {
                if !live_drafts.contains(&d) {
                    if !removing {
                        return Err(PROBLEM.into());
                    }
                    tx.execute("DELETE FROM drafts WHERE id=?1 AND project=?2", params![d, id])
                        .map_err(|_| PROBLEM.to_string())?;
                }
            }
        }

        let existing_projects: Vec<String> = tx
            .prepare("SELECT id FROM projects")
            .and_then(|mut s| s.query_map([], |r| r.get(0))?.collect())
            .map_err(|_| PROBLEM.to_string())?;
        for pid in existing_projects {
            if !live_projects.contains(&pid) {
                if !removing {
                    return Err(PROBLEM.into());
                }
                tx.execute("DELETE FROM links WHERE project=?1", [&pid]).map_err(|_| PROBLEM.to_string())?;
                tx.execute("DELETE FROM drafts WHERE project=?1", [&pid]).map_err(|_| PROBLEM.to_string())?;
                tx.execute("DELETE FROM projects WHERE id=?1", [&pid]).map_err(|_| PROBLEM.to_string())?;
                removed_dirs.push(pid);
            }
        }

        let existing_entries: Vec<String> = tx
            .prepare("SELECT id FROM entries")
            .and_then(|mut s| s.query_map([], |r| r.get(0))?.collect())
            .map_err(|_| PROBLEM.to_string())?;
        for eid in existing_entries {
            if !live_entries.contains(&eid) {
                if !removing {
                    return Err(PROBLEM.into());
                }
                tx.execute("DELETE FROM links WHERE entry=?1", [&eid]).map_err(|_| PROBLEM.to_string())?;
                let used_in_teaching: bool = tx
                    .prepare("SELECT entry FROM teaching_links WHERE entry=?1 LIMIT 1")
                    .and_then(|mut s| s.exists([&eid]))
                    .map_err(|_| PROBLEM.to_string())?;
                if used_in_teaching {
                    return Err(PROBLEM.into());
                }
                tx.execute("DELETE FROM search_index WHERE entry=?1", [&eid]).map_err(|_| PROBLEM.to_string())?;
                tx.execute("DELETE FROM attachments WHERE entry=?1", [&eid]).map_err(|_| PROBLEM.to_string())?;
                tx.execute("DELETE FROM revisions WHERE entry=?1", [&eid]).map_err(|_| PROBLEM.to_string())?;
                tx.execute("DELETE FROM entries WHERE id=?1", [&eid]).map_err(|_| PROBLEM.to_string())?;
                removed_dirs.push(eid);
            }
        }

        if let Some(bindings) = incoming_bindings {
            for b in &bindings {
                Self::write_binding_in_tx(&tx, b)?;
            }
        }
        if let Some(cards) = incoming_cards {
            for c in &cards {
                Self::write_card_in_tx(&tx, c)?;
            }
        }
        if let Some(offsets) = incoming_offsets {
            for o in &offsets {
                Self::write_offset_in_tx(&tx, o)?;
            }
        }

        tx.commit().map_err(|_| PROBLEM.to_string())?;

        // Clean orphaned files after SQLite commit
        let sources_base = self.root.join("Sources");
        for (owner, file) in removed_files {
            if let Ok(u) = asset_path(&file, &sources_base.join(&owner)) {
                let _ = fs::remove_file(u);
            }
        }
        for owner in removed_dirs {
            if is_valid_uuid(&owner) {
                let dir = sources_base.join(&owner);
                let _ = fs::remove_dir_all(dir);
            }
        }
        Ok(())
    }

    fn save_courses_in_tx(
        tx: &rusqlite::Transaction,
        courses: &[Value],
        entries: &HashSet<String>,
        removing: bool,
    ) -> Res<()> {
        let mut ids = HashSet::new();
        let mut live_courses = HashSet::new();
        for (i, c_val) in courses.iter().enumerate() {
            let mut c = c_val.as_object().cloned().ok_or_else(|| PROBLEM.to_string())?;
            let cid = c.get("id").and_then(|v| v.as_str()).filter(|s| is_valid_uuid(s)).ok_or_else(|| PROBLEM.to_string())?.to_string();
            if !ids.insert(cid.clone()) {
                return Err(PROBLEM.into());
            }
            live_courses.insert(cid.clone());
            let terms = c.remove("terms").and_then(|v| v.as_array().cloned()).ok_or_else(|| PROBLEM.to_string())?;
            if terms.is_empty() {
                return Err(PROBLEM.into());
            }
            tx.execute(
                "INSERT INTO courses VALUES(?1,?2,?3) ON CONFLICT(id) DO UPDATE SET body=excluded.body,ord=excluded.ord WHERE body!=excluded.body OR ord!=excluded.ord",
                params![cid, canonical_json(&Value::Object(c))?, i as i64],
            )
            .map_err(|_| PROBLEM.to_string())?;
            let mut live_terms = HashSet::new();
            for (j, t_val) in terms.iter().enumerate() {
                let mut t = t_val.as_object().cloned().ok_or_else(|| PROBLEM.to_string())?;
                let tid = t.get("id").and_then(|v| v.as_str()).filter(|s| is_valid_uuid(s)).ok_or_else(|| PROBLEM.to_string())?.to_string();
                if !ids.insert(tid.clone()) {
                    return Err(PROBLEM.into());
                }
                live_terms.insert(tid.clone());
                let lessons = t.remove("lessons").and_then(|v| v.as_array().cloned()).ok_or_else(|| PROBLEM.to_string())?;
                let links = t.remove("links").and_then(|v| v.as_array().cloned()).ok_or_else(|| PROBLEM.to_string())?;
                if lessons.is_empty() {
                    return Err(PROBLEM.into());
                }
                tx.execute(
                    "INSERT INTO offerings VALUES(?1,?2,?3,?4) ON CONFLICT(id) DO UPDATE SET body=excluded.body,ord=excluded.ord WHERE body!=excluded.body OR ord!=excluded.ord",
                    params![tid, cid, canonical_json(&Value::Object(t))?, j as i64],
                )
                .map_err(|_| PROBLEM.to_string())?;
                let mut live_lessons = HashSet::new();
                for (k, l) in lessons.iter().enumerate() {
                    let lid = l.get("id").and_then(|v| v.as_str()).filter(|s| is_valid_uuid(s)).ok_or_else(|| PROBLEM.to_string())?.to_string();
                    if !ids.insert(lid.clone()) {
                        return Err(PROBLEM.into());
                    }
                    live_lessons.insert(lid.clone());
                    tx.execute(
                        "INSERT INTO lessons VALUES(?1,?2,?3,?4) ON CONFLICT(id) DO UPDATE SET body=excluded.body,ord=excluded.ord WHERE body!=excluded.body OR ord!=excluded.ord",
                        params![lid, tid, canonical_json(l)?, k as i64],
                    )
                    .map_err(|_| PROBLEM.to_string())?;
                }
                let mut encoded_links = Vec::new();
                for l in &links {
                    encoded_links.push(canonical_json(l)?);
                }
                let existing_links: Vec<String> = tx
                    .prepare("SELECT body FROM teaching_links WHERE offering=?1 ORDER BY rowid")
                    .and_then(|mut s| s.query_map([&tid], |r| r.get(0))?.collect())
                    .map_err(|_| PROBLEM.to_string())?;
                if existing_links != encoded_links {
                    tx.execute("DELETE FROM teaching_links WHERE offering=?1", [&tid]).map_err(|_| PROBLEM.to_string())?;
                    for (link, raw_l) in links.iter().zip(encoded_links.iter()) {
                        let entry = link.get("entry").and_then(|v| v.as_str()).ok_or_else(|| PROBLEM.to_string())?;
                        let lesson = link.get("lesson").and_then(|v| v.as_str()).ok_or_else(|| PROBLEM.to_string())?;
                        let role = link.get("role").and_then(|v| v.as_str()).ok_or_else(|| PROBLEM.to_string())?;
                        if !entries.contains(entry)
                            || (!lesson.is_empty() && !live_lessons.contains(lesson))
                            || !["book", "outline", "plan", "calendar", "assessment", "reading"].contains(&role)
                        {
                            return Err(PROBLEM.into());
                        }
                        tx.execute(
                            "INSERT INTO teaching_links VALUES(?1,?2,?3,?4,?5)",
                            params![tid, lesson, entry, role, raw_l],
                        )
                        .map_err(|_| PROBLEM.to_string())?;
                    }
                }
                let old_lessons: Vec<String> = tx
                    .prepare("SELECT id FROM lessons WHERE offering=?1")
                    .and_then(|mut s| s.query_map([&tid], |r| r.get(0))?.collect())
                    .map_err(|_| PROBLEM.to_string())?;
                for lid in old_lessons {
                    if !live_lessons.contains(&lid) {
                        tx.execute("DELETE FROM lessons WHERE id=?1 AND offering=?2", params![lid, tid])
                            .map_err(|_| PROBLEM.to_string())?;
                    }
                }
            }
            let old_terms: Vec<String> = tx
                .prepare("SELECT id FROM offerings WHERE course=?1")
                .and_then(|mut s| s.query_map([&cid], |r| r.get(0))?.collect())
                .map_err(|_| PROBLEM.to_string())?;
            for tid in old_terms {
                if !live_terms.contains(&tid) {
                    if !removing {
                        return Err(PROBLEM.into());
                    }
                    tx.execute("DELETE FROM teaching_links WHERE offering=?1", [&tid]).map_err(|_| PROBLEM.to_string())?;
                    tx.execute("DELETE FROM lessons WHERE offering=?1", [&tid]).map_err(|_| PROBLEM.to_string())?;
                    tx.execute("DELETE FROM offerings WHERE id=?1 AND course=?2", params![tid, cid])
                        .map_err(|_| PROBLEM.to_string())?;
                }
            }
        }
        let old_courses: Vec<String> = tx
            .prepare("SELECT id FROM courses")
            .and_then(|mut s| s.query_map([], |r| r.get(0))?.collect())
            .map_err(|_| PROBLEM.to_string())?;
        for cid in old_courses {
            if !live_courses.contains(&cid) {
                if !removing {
                    return Err(PROBLEM.into());
                }
                let terms: Vec<String> = tx
                    .prepare("SELECT id FROM offerings WHERE course=?1")
                    .and_then(|mut s| s.query_map([&cid], |r| r.get(0))?.collect())
                    .map_err(|_| PROBLEM.to_string())?;
                for tid in terms {
                    tx.execute("DELETE FROM teaching_links WHERE offering=?1", [&tid]).map_err(|_| PROBLEM.to_string())?;
                    tx.execute("DELETE FROM lessons WHERE offering=?1", [&tid]).map_err(|_| PROBLEM.to_string())?;
                }
                tx.execute("DELETE FROM offerings WHERE course=?1", [&cid]).map_err(|_| PROBLEM.to_string())?;
                tx.execute("DELETE FROM courses WHERE id=?1", [&cid]).map_err(|_| PROBLEM.to_string())?;
            }
        }
        Ok(())
    }

    pub fn checkpoint(
        &self,
        reason: &str,
        files: &[HashMap<String, String>],
        record: &HashMap<String, String>,
    ) -> Res<String> {
        if !["merge", "remove", "draft", "course", "term", "session", "template", "restore"].contains(&reason) {
            return Err(PROBLEM.into());
        }
        let base = ensure_private_dir(&self.root.join("Backups"))?;
        let name = format!("{}-{}-{}", shanghai_stamp(), reason, Uuid::new_v4());
        let dest = ensure_private_dir(&base.join(&name))?;
        let work: Res<()> = (|| {
            self.backup_database(&dest.join("ConField.sqlite"))?;
            for f in files {
                let owner = f.get("owner").filter(|s| is_valid_uuid(s)).ok_or_else(|| PROBLEM.to_string())?;
                let file = f.get("id").ok_or_else(|| PROBLEM.to_string())?;
                let digest = f.get("digest").ok_or_else(|| PROBLEM.to_string())?;
                let src = asset_path(file, &self.root.join("Sources").join(owner))?;
                let dir = ensure_private_dir(&dest.join("Sources").join(owner))?;
                let target = asset_path(file, &dir)?;
                fs::copy(&src, &target).map_err(|_| PROBLEM.to_string())?;
                set_private_file_perms(&target);
                if sha256_b64_file(&target)? != *digest {
                    return Err("Source link changed. Import the file again.".into());
                }
            }
            if !record.is_empty() {
                let bytes = serde_json::to_vec(record).map_err(|_| PROBLEM.to_string())?;
                fs::write(dest.join("action.json"), bytes).map_err(|_| PROBLEM.to_string())?;
            }
            Ok(())
        })();
        if let Err(e) = work {
            let _ = fs::remove_dir_all(&dest);
            return Err(e);
        }
        Ok(name)
    }

    pub fn index_pages(&mut self, pages: &[String], file_id: &str, entry_id: &str) -> Res<()> {
        let exists: bool = self
            .conn
            .prepare("SELECT id FROM attachments WHERE entry=?1 AND id=?2")
            .and_then(|mut s| s.exists(params![entry_id, file_id]))
            .map_err(|_| PROBLEM.to_string())?;
        if !exists {
            return Err(PROBLEM.into());
        }
        let tx = self.conn.transaction().map_err(|_| PROBLEM.to_string())?;
        tx.execute("DELETE FROM search_index WHERE attachment=?1", [file_id])
            .map_err(|_| PROBLEM.to_string())?;
        for (i, t) in pages.iter().enumerate() {
            if !t.is_empty() {
                tx.execute(
                    "INSERT INTO search_index VALUES(?1,?2,?3,?4)",
                    params![entry_id, file_id, (i + 1).to_string(), t],
                )
                .map_err(|_| PROBLEM.to_string())?;
            }
        }
        tx.commit().map_err(|_| PROBLEM.to_string())?;
        Ok(())
    }

    pub fn search(&self, q: &str) -> Res<Vec<Vec<String>>> {
        let phrase = format!("\"{}\"", q.replace('"', "\"\""));
        let mut st = self
            .conn
            .prepare(
                "SELECT entry,attachment,CAST(page AS TEXT),substr(content,max(1,instr(lower(content),lower(?1))-42),135) FROM search_index WHERE rowid IN (
                  SELECT rowid FROM search_index WHERE search_index MATCH ?2
                  UNION SELECT rowid FROM search_index WHERE instr(lower(content),lower(?3))>0
                ) ORDER BY rowid LIMIT 3000",
            )
            .map_err(|_| PROBLEM.to_string())?;
        let rows = st
            .query_map(params![q, phrase, q], |r| {
                Ok(vec![
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                ])
            })
            .map_err(|_| PROBLEM.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|_| PROBLEM.to_string())
    }

    pub fn versions(&self, id: &str) -> Res<Vec<Value>> {
        self.query_json_col("SELECT body FROM revisions WHERE entry=?1 ORDER BY n DESC LIMIT 20", id)
    }

    pub fn patch_draft(&mut self, project_id: &str, draft: &Value, updated: i64) -> Res<()> {
        let did = draft
            .get("id")
            .and_then(|v| v.as_str())
            .filter(|s| is_valid_uuid(s))
            .ok_or_else(|| PROBLEM.to_string())?;
        if !is_valid_uuid(project_id) {
            return Err(PROBLEM.into());
        }
        let body = canonical_json(draft)?;
        let tx = self.conn.transaction().map_err(|_| PROBLEM.to_string())?;
        let exists: bool = tx
            .prepare("SELECT ord FROM drafts WHERE id=?1 AND project=?2")
            .and_then(|mut s| s.exists(params![did, project_id]))
            .map_err(|_| PROBLEM.to_string())?;
        if !exists {
            return Err(PROBLEM.into());
        }
        tx.execute("UPDATE drafts SET body=?1 WHERE id=?2 AND project=?3", params![body, did, project_id])
            .map_err(|_| PROBLEM.to_string())?;
        if let Ok(prow) = tx.query_row::<String, _, _>("SELECT body FROM projects WHERE id=?1", [project_id], |r| r.get(0)) {
            if let Ok(mut p) = serde_json::from_str::<Obj>(&prow) {
                p.insert("updated".into(), json!(updated));
                tx.execute(
                    "UPDATE projects SET body=?1 WHERE id=?2",
                    params![canonical_json(&Value::Object(p))?, project_id],
                )
                .map_err(|_| PROBLEM.to_string())?;
            }
        }
        tx.commit().map_err(|_| PROBLEM.to_string())?;
        Ok(())
    }

    pub fn upsert_entries(&mut self, entries: &[Value]) -> Res<usize> {
        let mut count = 0usize;
        let tx = self.conn.transaction().map_err(|_| PROBLEM.to_string())?;
        for e in entries {
            let id = e.get("id").and_then(|v| v.as_str()).filter(|s| is_valid_uuid(s)).ok_or_else(|| PROBLEM.to_string())?;
            let kind = e.get("kind").and_then(|v| v.as_str()).ok_or_else(|| PROBLEM.to_string())?;
            if !["reference", "note", "teaching", "policy"].contains(&kind) {
                return Err(PROBLEM.into());
            }
            let title = e.get("title").and_then(|v| v.as_str()).ok_or_else(|| PROBLEM.to_string())?;
            let enc = canonical_json(e)?;
            let existing: Option<String> = tx.query_row("SELECT body FROM entries WHERE id=?1", [id], |r| r.get(0)).ok();
            if existing.as_deref() != Some(enc.as_str()) {
                tx.execute(
                    "INSERT INTO entries VALUES(?1,?2,?3,?4,1) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,title=excluded.title,body=excluded.body,revision=revision+1",
                    params![id, kind, title, enc],
                )
                .map_err(|_| PROBLEM.to_string())?;
                tx.execute("INSERT INTO revisions SELECT id,revision,body FROM entries WHERE id=?1", [id])
                    .map_err(|_| PROBLEM.to_string())?;
                if let Some(files) = e.get("files").and_then(|v| v.as_array()) {
                    for f in files {
                        let key = f.get("id").and_then(|v| v.as_str()).ok_or_else(|| PROBLEM.to_string())?;
                        let sha = f.get("digest").and_then(|v| v.as_str()).ok_or_else(|| PROBLEM.to_string())?;
                        tx.execute(
                            "INSERT OR REPLACE INTO attachments VALUES(?1,?2,?3,?4)",
                            params![key, id, sha, canonical_json(f)?],
                        )
                        .map_err(|_| PROBLEM.to_string())?;
                    }
                }
                tx.execute("DELETE FROM search_index WHERE entry=?1 AND attachment=''", [id])
                    .map_err(|_| PROBLEM.to_string())?;
                let text = ["title", "tags", "folder", "body", "search", "date", "issuer"]
                    .iter()
                    .filter_map(|k| e.get(*k).and_then(|v| v.as_str()))
                    .collect::<Vec<_>>()
                    .join("\n");
                tx.execute("INSERT INTO search_index VALUES(?1,'',0,?2)", params![id, text])
                    .map_err(|_| PROBLEM.to_string())?;
                count += 1;
            }
        }
        tx.commit().map_err(|_| PROBLEM.to_string())?;
        Ok(count)
    }

    fn write_binding_in_tx(tx: &rusqlite::Transaction, b: &Value) -> Res<()> {
        let id = b.get("id").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).ok_or_else(|| PROBLEM.to_string())?;
        let eid = b.get("entry_id").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).ok_or_else(|| PROBLEM.to_string())?;
        let provider = b.get("provider").and_then(|v| v.as_str()).filter(|s| ["zotero", "obsidian"].contains(s)).ok_or_else(|| PROBLEM.to_string())?;
        let rkey = b.get("remote_key").and_then(|v| v.as_str()).ok_or_else(|| PROBLEM.to_string())?;
        tx.execute(
            "INSERT OR REPLACE INTO external_bindings VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
            params![
                id,
                eid,
                provider,
                b.get("library_id").and_then(|v| v.as_str()).unwrap_or("1"),
                rkey,
                b.get("citekey").and_then(|v| v.as_str()).unwrap_or(""),
                b.get("remote_version").and_then(|v| v.as_i64()).unwrap_or(0),
                b.get("local_hash").and_then(|v| v.as_str()).unwrap_or(""),
                b.get("remote_hash").and_then(|v| v.as_str()).unwrap_or(""),
                b.get("base_hash").and_then(|v| v.as_str()).unwrap_or(""),
                b.get("sync_state").and_then(|v| v.as_str()).unwrap_or("synced"),
                b.get("synced_at").and_then(|v| v.as_i64()).unwrap_or_else(now_ms),
            ],
        )
        .map_err(|_| PROBLEM.to_string())?;
        Ok(())
    }

    fn write_card_in_tx(tx: &rusqlite::Transaction, c: &Value) -> Res<()> {
        let card_id = c.get("card_id").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).ok_or_else(|| PROBLEM.to_string())?;
        let domain = c.get("domain").and_then(|v| v.as_str()).filter(|s| ["research", "teaching"].contains(s)).ok_or_else(|| PROBLEM.to_string())?;
        let card_type = c.get("card_type").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).ok_or_else(|| PROBLEM.to_string())?;
        let title = c.get("title").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).ok_or_else(|| PROBLEM.to_string())?;
        let refs_json = canonical_json(c.get("source_refs").unwrap_or(&json!([])))?;
        let hashes_json = canonical_json(c.get("source_hashes").unwrap_or(&json!({})))?;
        tx.execute(
            "INSERT OR REPLACE INTO compiled_cards VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
            params![
                card_id,
                domain,
                card_type,
                title,
                c.get("status").and_then(|v| v.as_str()).unwrap_or("draft"),
                c.get("verification_tier").and_then(|v| v.as_str()).unwrap_or("T2"),
                c.get("formal_state_boundary").and_then(|v| v.as_str()).unwrap_or("personal_working_note"),
                c.get("body_md").and_then(|v| v.as_str()).unwrap_or(""),
                refs_json,
                hashes_json,
                c.get("updated_at").and_then(|v| v.as_i64()).unwrap_or_else(now_ms),
            ],
        )
        .map_err(|_| PROBLEM.to_string())?;
        Ok(())
    }

    fn write_offset_in_tx(tx: &rusqlite::Transaction, o: &Value) -> Res<()> {
        let att_id = o.get("attachment_id").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).ok_or_else(|| PROBLEM.to_string())?;
        let eid = o.get("entry_id").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).ok_or_else(|| PROBLEM.to_string())?;
        tx.execute(
            "INSERT OR REPLACE INTO page_offset_receipts VALUES(?1,?2,?3,?4,?5,?6,?7)",
            params![
                att_id,
                eid,
                o.get("edition_label").and_then(|v| v.as_str()).unwrap_or(""),
                o.get("printed_page_offset").and_then(|v| v.as_i64()).unwrap_or(0),
                o.get("sample_pdf_page").and_then(|v| v.as_i64()).unwrap_or(1),
                o.get("sample_printed_page").and_then(|v| v.as_str()).unwrap_or(""),
                o.get("verified_at").and_then(|v| v.as_i64()).unwrap_or_else(now_ms),
            ],
        )
        .map_err(|_| PROBLEM.to_string())?;
        Ok(())
    }

    pub fn upsert_external_bindings(&mut self, bindings: &[Value]) -> Res<()> {
        let tx = self.conn.transaction().map_err(|_| PROBLEM.to_string())?;
        for b in bindings {
            Self::write_binding_in_tx(&tx, b)?;
        }
        tx.commit().map_err(|_| PROBLEM.to_string())?;
        Ok(())
    }

    pub fn upsert_compiled_card(&mut self, card: &Value) -> Res<()> {
        let mut c = card.clone();
        if let Some(refs) = c.get("source_refs").and_then(|v| v.as_array()).cloned() {
            if !refs.is_empty() {
                let mut hashes = c
                    .get("source_hashes")
                    .and_then(|v| v.as_object())
                    .cloned()
                    .unwrap_or_default();
                for r in refs {
                    if let Some(eid) = r.as_str() {
                        if let Ok(body) = self.conn.query_row::<String, _, _>(
                            "SELECT body FROM entries WHERE id=?1",
                            [eid],
                            |row| row.get(0),
                        ) {
                            hashes.insert(eid.to_string(), Value::String(sha256_hex_str(&body)));
                        }
                    }
                }
                if let Some(obj) = c.as_object_mut() {
                    obj.insert("source_hashes".into(), Value::Object(hashes));
                }
            }
        }
        let tx = self.conn.transaction().map_err(|_| PROBLEM.to_string())?;
        Self::write_card_in_tx(&tx, &c)?;
        tx.commit().map_err(|_| PROBLEM.to_string())?;
        Ok(())
    }

    pub fn delete_compiled_card(&mut self, card_id: &str) -> Res<()> {
        self.conn
            .execute("DELETE FROM compiled_cards WHERE card_id=?1", [card_id])
            .map_err(|_| PROBLEM.to_string())?;
        Ok(())
    }

    pub fn check_compiled_card_drift(&self) -> Res<Vec<Value>> {
        let mut st = self
            .conn
            .prepare("SELECT card_id,title,status,source_hashes FROM compiled_cards")
            .map_err(|_| PROBLEM.to_string())?;
        let rows: Vec<(String, String, String, String)> = st
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
            .map_err(|_| PROBLEM.to_string())?
            .collect::<Result<_, _>>()
            .map_err(|_| PROBLEM.to_string())?;
        let mut drifted = Vec::new();
        for (cid, title, status, h_raw) in rows {
            let Ok(hashes) = serde_json::from_str::<HashMap<String, String>>(&h_raw) else {
                continue;
            };
            if hashes.is_empty() {
                continue;
            }
            let mut changed = Vec::new();
            for (eid, expected) in hashes {
                match self.conn.query_row::<String, _, _>("SELECT body FROM entries WHERE id=?1", [&eid], |r| r.get(0)) {
                    Ok(body) => {
                        if sha256_hex_str(&body) != expected {
                            changed.push(eid);
                        }
                    }
                    Err(_) => changed.push(eid),
                }
            }
            if !changed.is_empty() {
                changed.sort();
                drifted.push(json!({
                    "card_id": cid,
                    "title": title,
                    "status": status,
                    "driftedEntries": changed
                }));
            }
        }
        Ok(drifted)
    }

    pub fn upsert_page_offset_receipt(&mut self, receipt: &Value) -> Res<()> {
        let tx = self.conn.transaction().map_err(|_| PROBLEM.to_string())?;
        Self::write_offset_in_tx(&tx, receipt)?;
        tx.commit().map_err(|_| PROBLEM.to_string())?;
        Ok(())
    }
}
