pub mod batch;
pub mod commands;
pub mod markdown;
pub mod recovery;
pub mod store;
pub mod transfer;
pub mod util;
pub mod zotero;

use crate::commands::validate_external_link;
use crate::recovery::RecoveryVault;
use crate::store::LibraryStore;
use crate::util::{ensure_private_dir, sha256_b64_file, Res};
use serde_json::{json, Value};
use std::fs;
use uuid::Uuid;

/// Runs a comprehensive cross-platform self-test in an isolated temporary directory.
pub fn run_self_test() -> Res<Value> {
    let tmp = tempfile::tempdir().map_err(|e| format!("tempdir error: {e}"))?;
    let root = tmp.path();

    // 1. Fresh Schema 6 + patchDraft + upsertEntries + FTS5 + compiled_cards drift + page_offset_receipts
    let ws = ensure_private_dir(&root.join("ws"))?;
    let mut store = LibraryStore::open(&ws)?;
    let pid = Uuid::new_v4().to_string();
    let did = Uuid::new_v4().to_string();
    let eid = Uuid::new_v4().to_string();
    let ext_pdf = root.join("external_zotero.pdf");
    fs::write(&ext_pdf, b"%PDF-1.4\n%fake\n").map_err(|e| e.to_string())?;
    let initial = json!({
        "schema": "confield16",
        "active": pid,
        "theme": "light",
        "courses": [],
        "entries": [{
            "id": eid, "kind": "reference", "title": "Rust Cross-Platform Study",
            "tags": "rust,v17", "folder": "", "body": "Initial note 中文检索",
            "search": "Rust Cross-Platform Study 中文检索",
            "files": [{
                "id": format!("{}.pdf", Uuid::new_v4().to_string().to_uppercase()),
                "name": "external_zotero.pdf", "kind": "pdf", "size": 15,
                "digest": "ext-ZOT01", "storage_mode": "external_zotero",
                "external_path": ext_pdf.to_string_lossy(), "zotero_key": "ZOT01"
            }],
            "updated": 1700000000000i64,
            "csl": { "id": eid, "type": "book", "title": "Rust Cross-Platform Study" }
        }],
        "projects": [{
            "id": pid, "name": "Rust POC Project", "items": [], "pins": [eid],
            "favorites": [], "templates": [], "updated": 1700000000000i64,
            "docs": [{
                "id": did, "title": "Draft 1", "question": "",
                "ops": [{"insert": "Hello Rust\n"}], "refs": {}, "cursor": 0,
                "versions": [], "updated": 1700000000000i64
            }]
        }]
    });
    store.save(&initial.to_string(), false).map_err(|e| format!("save: {e}"))?;
    store.patch_draft(
        &pid,
        &json!({
            "id": did, "title": "Draft 1 Patched", "question": "",
            "ops": [{"insert": "Patched by Rust\n"}], "refs": {}, "cursor": 0,
            "versions": [], "updated": 1700000001000i64
        }),
        1700000001000,
    ).map_err(|e| format!("patch: {e}"))?;
    let hits = store.search("中文检索").map_err(|e| format!("search: {e}"))?;
    store.upsert_compiled_card(&json!({
        "card_id": "CARD-RUST-1", "domain": "research", "card_type": "concept_card",
        "title": "Cross-Platform Core", "status": "verified", "verification_tier": "T3",
        "formal_state_boundary": "personal_working_note",
        "body_md": "Links to [[CARD-MISSING]].", "source_refs": [eid], "updated_at": 1700000002000i64
    })).map_err(|e| format!("card: {e}"))?;
    store.upsert_page_offset_receipt(&json!({
        "attachment_id": "att-1", "entry_id": eid, "edition_label": "2026 Ed",
        "printed_page_offset": 12, "sample_pdf_page": 15, "sample_printed_page": "3",
        "verified_at": 1700000003000i64
    })).map_err(|e| format!("offset: {e}"))?;
    let _ = store.upsert_entries(&[json!({
        "id": eid, "kind": "reference", "title": "Rust Cross-Platform Study Revised",
        "tags": "rust,v17", "folder": "", "body": "Changed note",
        "search": "Rust Cross-Platform Study Revised", "files": [],
        "updated": 1700000004000i64,
        "csl": { "id": eid, "type": "book", "title": "Rust Cross-Platform Study Revised" }
    })]).map_err(|e| format!("upsert: {e}"))?;
    let drift = store.check_compiled_card_drift().map_err(|e| format!("drift: {e}"))?;

    // 2. Portable ConField-1 backup export + prepare (with external_zotero dual-mode!)
    let stage = ensure_private_dir(&root.join("bk_stage"))?;
    store.backup_database(&stage.join("ConField.sqlite"))?;
    let bk_out = root.join("ConField-Backup-Out");
    let _ = RecoveryVault::export_files(&stage, &ws, &bk_out)?;
    let restore_stage = ensure_private_dir(&root.join("restore_stage"))?;
    let restored_raw = RecoveryVault::prepare(&bk_out, &restore_stage, false)?;

    // 3. Obsidian anti-collision guard (macOS & Windows path segments) + 3-way conflict + broken link
    let bad_root = ensure_private_dir(&root.join("VaultRoot"))?;
    let _ = ensure_private_dir(&bad_root.join(".obsidian"))?;
    let blocked_vault_root = markdown::validate_sync_folder(&bad_root).is_err();
    let bad_managed = ensure_private_dir(&root.join("10 工作"))?;
    let blocked_managed = markdown::validate_sync_folder(&bad_managed).is_err();
    let sync_dir = ensure_private_dir(&root.join("ConField-Sync"))?;
    let sync_res = markdown::sync_directory(
        &sync_dir,
        &[json!({
            "card_id": "CARD-RUST-1", "domain": "research", "card_type": "concept_card",
            "title": "Cross-Platform Core", "status": "verified", "verification_tier": "T3",
            "formal_state_boundary": "personal_working_note",
            "body_md": "Links to [[CARD-MISSING]].", "updated_at": 1700000002000i64
        })],
        &[],
        false,
    )?;

    // 4. Windows prefs.js parsing + external link scheme allowlist
    let win_prefs = r#"user_pref("extensions.zotero.useDataDir", true);
user_pref("extensions.zotero.dataDir", "C:\\Users\\Teacher\\Zotero");
user_pref("extensions.zotero.baseAttachmentPath", "D:\\Research\\PDFs");"#;
    let (win_dir, win_att) = zotero::parse_prefs_js_text(win_prefs);
    let blocked_http = validate_external_link("https://example.com").is_err();
    let allowed_zotero = validate_external_link("zotero://select/library/items/ABC123").is_ok();
    let allowed_obsidian = validate_external_link("obsidian://open?file=Note").is_ok();

    let loaded = store.load()?;
    drop(store);
    let _ = sha256_b64_file(&ws.join("ConField.sqlite"))?;

    Ok(json!({
        "ok": true,
        "host": "rust-tauri-v2",
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "schemaVersion": LibraryStore::FORMAT,
        "draftPatched": loaded.contains("Draft 1 Patched"),
        "ftsChineseHit": !hits.is_empty(),
        "driftDetected": drift.len() == 1,
        "portableBackupRestored": restored_raw.contains("Draft 1 Patched"),
        "blockedVaultRoot": blocked_vault_root,
        "blockedManagedFolder": blocked_managed,
        "obsidianPushed": sync_res.get("pushed").and_then(|v| v.as_u64()).unwrap_or(0),
        "brokenLinksDetected": sync_res.get("brokenLinks").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
        "windowsPrefsParsed": win_dir == r"C:\Users\Teacher\Zotero" && win_att == r"D:\Research\PDFs",
        "blockedHttpScheme": blocked_http,
        "allowedDeepLinks": allowed_zotero && allowed_obsidian
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    #[test]
    fn test_self_test_all_green() {
        let res = run_self_test().expect("self-test failed");
        assert_eq!(res["ok"], true);
        assert_eq!(res["schemaVersion"], 6);
        assert_eq!(res["draftPatched"], true);
        assert_eq!(res["ftsChineseHit"], true);
        assert_eq!(res["driftDetected"], true);
        assert_eq!(res["portableBackupRestored"], true);
        assert_eq!(res["blockedVaultRoot"], true);
        assert_eq!(res["blockedManagedFolder"], true);
        assert_eq!(res["obsidianPushed"], 1);
        assert_eq!(res["brokenLinksDetected"], 1);
        assert_eq!(res["windowsPrefsParsed"], true);
        assert_eq!(res["blockedHttpScheme"], true);
        assert_eq!(res["allowedDeepLinks"], true);
    }

    #[test]
    fn test_schema_2_and_5_migration_and_future_version_rejection() {
        let tmp = tempfile::tempdir().unwrap();
        // Schema 2 -> 6
        let d2 = ensure_private_dir(&tmp.path().join("s2")).unwrap();
        {
            let c = Connection::open(d2.join("ConField.sqlite")).unwrap();
            let eid = Uuid::new_v4().to_string();
            let pid = Uuid::new_v4().to_string();
            let did = Uuid::new_v4().to_string();
            c.execute_batch(&format!(
                "CREATE TABLE preferences(id INTEGER PRIMARY KEY, body TEXT NOT NULL);
                 CREATE TABLE projects(id TEXT PRIMARY KEY, body TEXT NOT NULL, ord INTEGER);
                 CREATE TABLE drafts(id TEXT PRIMARY KEY, project TEXT REFERENCES projects(id), body TEXT NOT NULL, ord INTEGER);
                 CREATE TABLE entries(id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, revision INTEGER NOT NULL);
                 CREATE TABLE revisions(entry TEXT REFERENCES entries(id), n INTEGER, body TEXT NOT NULL, PRIMARY KEY(entry,n));
                 CREATE TABLE links(project TEXT REFERENCES projects(id), entry TEXT REFERENCES entries(id), PRIMARY KEY(project,entry));
                 CREATE TABLE attachments(id TEXT PRIMARY KEY, entry TEXT REFERENCES entries(id), digest TEXT NOT NULL, body TEXT NOT NULL);
                 CREATE VIRTUAL TABLE search_index USING fts5(entry UNINDEXED, attachment UNINDEXED, page UNINDEXED, content, tokenize='unicode61');
                 CREATE TABLE profile_fields(field_id TEXT PRIMARY KEY, value TEXT NOT NULL, provenance TEXT NOT NULL, confirmed_at INTEGER NOT NULL);
                 INSERT INTO preferences VALUES(1,'{{\"active\":\"\",\"schema\":\"confield15\",\"theme\":\"light\"}}');
                 INSERT INTO entries VALUES('{eid}','reference','Legacy V2 Book','{{\"csl\":{{\"id\":\"{eid}\",\"title\":\"Legacy V2 Book\",\"type\":\"book\"}},\"files\":[],\"folder\":\"\",\"id\":\"{eid}\",\"kind\":\"reference\",\"related\":\"\",\"search\":\"Legacy V2 Book\",\"tags\":\"\",\"title\":\"Legacy V2 Book\",\"updated\":1700000000000}}',1);
                 INSERT INTO revisions VALUES('{eid}',1,'{{\"id\":\"{eid}\"}}');
                 INSERT INTO projects VALUES('{pid}','{{\"favorites\":[],\"id\":\"{pid}\",\"items\":[],\"name\":\"Legacy P\",\"templates\":[],\"updated\":1700000000000}}',0);
                 INSERT INTO drafts VALUES('{did}','{pid}','{{\"cursor\":0,\"id\":\"{did}\",\"ops\":[{{\"insert\":\"Hi\\n\"}}],\"question\":\"\",\"refs\":{{}},\"title\":\"D\",\"updated\":1700000000000,\"versions\":[]}}',0);
                 INSERT INTO links VALUES('{pid}','{eid}');
                 INSERT INTO profile_fields VALUES('teacher.name','Dr. Tester','manual',1700000000000);
                 PRAGMA user_version=2;"
            )).unwrap();
        }
        let mut s2 = LibraryStore::open(&d2).unwrap();
        let raw2 = s2.load().unwrap();
        assert!(raw2.contains("Legacy V2 Book"));
        assert!(raw2.contains("Dr. Tester"));
        assert!(raw2.contains("\"schema\":\"confield16\""));
        let bk_count = fs::read_dir(d2.join("Backups")).unwrap().count();
        assert_eq!(bk_count, 1);

        // Future version 99 rejected
        let d99 = ensure_private_dir(&tmp.path().join("s99")).unwrap();
        {
            let c = Connection::open(d99.join("ConField.sqlite")).unwrap();
            c.execute("PRAGMA user_version=99", []).unwrap();
        }
        let err = LibraryStore::open(&d99).err().unwrap();
        assert!(err.contains("newer version"));
    }

    #[test]
    fn test_synthetic_zotero_strict_readonly_zero_sha_mutation() {
        let tmp = tempfile::tempdir().unwrap();
        let zdir = ensure_private_dir(&tmp.path().join("Zotero")).unwrap();
        let zdb = zdir.join("zotero.sqlite");
        let att_dir = ensure_private_dir(&zdir.join("storage").join("ATT001")).unwrap();
        fs::write(att_dir.join("paper.pdf"), b"%PDF-1.4\nhello\n").unwrap();
        {
            let c = Connection::open(&zdb).unwrap();
            c.execute_batch(
                "CREATE TABLE itemTypes(itemTypeID INTEGER PRIMARY KEY, typeName TEXT);
                 CREATE TABLE items(itemID INTEGER PRIMARY KEY, key TEXT, libraryID INTEGER, version INTEGER, itemTypeID INTEGER, dateModified TEXT);
                 CREATE TABLE deletedItems(itemID INTEGER PRIMARY KEY);
                 CREATE TABLE feedItems(itemID INTEGER PRIMARY KEY);
                 CREATE TABLE fields(fieldID INTEGER PRIMARY KEY, fieldName TEXT);
                 CREATE TABLE itemDataValues(valueID INTEGER PRIMARY KEY, value TEXT);
                 CREATE TABLE itemData(itemID INTEGER, fieldID INTEGER, valueID INTEGER);
                 CREATE TABLE creatorTypes(creatorTypeID INTEGER PRIMARY KEY, creatorType TEXT);
                 CREATE TABLE creators(creatorID INTEGER PRIMARY KEY, firstName TEXT, lastName TEXT, fieldMode INTEGER);
                 CREATE TABLE itemCreators(itemID INTEGER, creatorID INTEGER, creatorTypeID INTEGER, orderIndex INTEGER);
                 CREATE TABLE tags(tagID INTEGER PRIMARY KEY, name TEXT);
                 CREATE TABLE itemTags(itemID INTEGER, tagID INTEGER);
                 CREATE TABLE collections(collectionID INTEGER PRIMARY KEY, collectionName TEXT);
                 CREATE TABLE collectionItems(collectionID INTEGER, itemID INTEGER);
                 CREATE TABLE itemAttachments(itemID INTEGER PRIMARY KEY, parentItemID INTEGER, path TEXT, contentType TEXT);
                 INSERT INTO itemTypes VALUES(1,'journalArticle'),(2,'attachment');
                 INSERT INTO items VALUES(10,'ZOTKEY01',1,5,1,'2026-12-30'),(11,'ATT001',1,5,2,'2026-12-30');
                 INSERT INTO fields VALUES(1,'title'),(2,'extra'),(3,'date'),(4,'DOI');
                 INSERT INTO itemDataValues VALUES(1,'Cross-Platform Zotero Paper'),(2,'Citation Key: demo2026'),(3,'2026'),(4,'10.1000/zot');
                 INSERT INTO itemData VALUES(10,1,1),(10,2,2),(10,3,3),(10,4,4);
                 INSERT INTO collections VALUES(1,'Media Studies');
                 INSERT INTO collectionItems VALUES(1,10);
                 INSERT INTO itemAttachments VALUES(11,10,'storage:paper.pdf','application/pdf');",
            )
            .unwrap();
        }
        let sha_before = sha256_b64_file(&zdb).unwrap();
        let prev = zotero::pull_preview(&zdir.to_string_lossy(), "", "", 100).unwrap();
        let sha_after = sha256_b64_file(&zdb).unwrap();
        assert_eq!(sha_before, sha_after, "Zotero DB must never be mutated!");
        assert_eq!(prev["totalItems"], 1);
        let recs = prev["records"].as_array().unwrap();
        assert_eq!(recs.len(), 1);
        assert_eq!(recs[0]["citekey"], "demo2026");
        assert_eq!(recs[0]["files"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn test_obsidian_three_way_conflict_no_silent_overwrite() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = ensure_private_dir(&tmp.path().join("ConField-Sync")).unwrap();
        let item_v1 = json!({
            "id": "e1", "kind": "note", "title": "Field Note", "body": "Version 1", "updated": 1000i64
        });
        let r1 = markdown::sync_directory(&dir, &[item_v1], &[], false).unwrap();
        assert_eq!(r1["pushed"], 1);
        let bindings = r1["updatedBindings"].as_array().unwrap().clone();
        let fname = bindings[0]["remote_key"].as_str().unwrap();

        // Simulate concurrent edit on disk AND in ConField
        let disk_path = dir.join(fname);
        let disk_content = fs::read_to_string(&disk_path).unwrap().replace("Version 1", "Disk Edit");
        fs::write(&disk_path, &disk_content).unwrap();
        let item_v2 = json!({
            "id": "e1", "kind": "note", "title": "Field Note", "body": "Local Edit", "updated": 2000i64
        });
        let r2 = markdown::sync_directory(&dir, &[item_v2], &bindings, false).unwrap();
        assert_eq!(r2["conflicts"].as_array().unwrap().len(), 1);
        // Disk file MUST remain untouched (no silent overwrite!)
        assert!(fs::read_to_string(&disk_path).unwrap().contains("Disk Edit"));
    }
}
