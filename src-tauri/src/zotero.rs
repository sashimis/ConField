use crate::util::{atomic_write, ensure_private_dir, now_ms, shanghai_stamp, Res};
use regex::Regex;
use rusqlite::{Connection, OpenFlags};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::time::Duration;
use uuid::Uuid;

const ZOTERO_ERROR: &str = "Cannot read the selected Zotero library. Check that zotero.sqlite exists and is readable.";

fn type_map(ztype: &str) -> &'static str {
    match ztype {
        "journalArticle" => "article-journal",
        "book" => "book",
        "bookSection" => "chapter",
        "thesis" => "thesis",
        "conferencePaper" => "paper-conference",
        "report" => "report",
        "webpage" => "webpage",
        "magazineArticle" => "article-magazine",
        "newspaperArticle" => "article-newspaper",
        "manuscript" => "manuscript",
        _ => "document",
    }
}

pub fn load_settings(root: &Path) -> HashMap<String, String> {
    let p = root.join("connector-settings.json");
    fs::read_to_string(p)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save_settings(root: &Path, patch: HashMap<String, String>) -> Res<()> {
    let mut cur = load_settings(root);
    for (k, v) in patch {
        cur.insert(k, v);
    }
    let bytes = serde_json::to_vec_pretty(&cur).map_err(|e| format!("Settings encode error: {e}"))?;
    atomic_write(&root.join("connector-settings.json"), &bytes)
}

/// Parses Mozilla/Zotero `prefs.js` text (works on both macOS POSIX paths and Windows `C:\\Users\\...` paths).
pub fn parse_prefs_js_text(text: &str) -> (String, String) {
    let rx = Regex::new(r#"user_pref\("([^"]+)",\s*(true|false|"((?:\\.|[^"\\])*)")\);"#).unwrap();
    let mut use_data_dir = false;
    let mut data_dir = String::new();
    let mut base_att = String::new();
    for cap in rx.captures_iter(text) {
        let key = &cap[1];
        let raw_val = &cap[2];
        let str_val = cap
            .get(3)
            .map(|m| m.as_str().replace("\\\\", "\\").replace("\\\"", "\""))
            .unwrap_or_default();
        if key == "extensions.zotero.useDataDir" {
            use_data_dir = raw_val == "true";
        } else if key == "extensions.zotero.dataDir" && !str_val.is_empty() {
            data_dir = str_val;
        } else if key == "extensions.zotero.baseAttachmentPath" && !str_val.is_empty() {
            base_att = str_val;
        }
    }
    (if use_data_dir { data_dir } else { String::new() }, base_att)
}

fn zotero_profiles_dir() -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    {
        dirs::home_dir().map(|h| h.join("Library/Application Support/Zotero/Profiles"))
    }
    #[cfg(target_os = "windows")]
    {
        dirs::config_dir().map(|c| c.join("Zotero").join("Zotero").join("Profiles"))
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        dirs::home_dir().map(|h| h.join(".zotero/zotero"))
    }
}

fn parse_local_prefs_js() -> (String, String) {
    let Some(profiles_dir) = zotero_profiles_dir() else {
        return (String::new(), String::new());
    };
    let Ok(rd) = fs::read_dir(&profiles_dir) else {
        return (String::new(), String::new());
    };
    let mut dirs_list: Vec<PathBuf> = rd.filter_map(|e| e.ok().map(|x| x.path())).collect();
    dirs_list.sort();
    for prof in dirs_list {
        let prefs = prof.join("prefs.js");
        if let Ok(txt) = fs::read_to_string(&prefs) {
            let (d, b) = parse_prefs_js_text(&txt);
            if !d.is_empty() || !b.is_empty() {
                return (d, b);
            }
        }
    }
    (String::new(), String::new())
}

pub fn ping_desktop_api() -> bool {
    let addr: SocketAddr = ([127, 0, 0, 1], 23119).into();
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(350)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(350)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(350)));
    if stream
        .write_all(b"GET /connector/ping HTTP/1.1\r\nHost: 127.0.0.1:23119\r\nConnection: close\r\n\r\n")
        .is_err()
    {
        return false;
    }
    let mut buf = [0u8; 64];
    let n = stream.read(&mut buf).unwrap_or(0);
    let head = String::from_utf8_lossy(&buf[..n]);
    head.contains("200 ") || head.contains("204 ")
}

pub fn discover(root: Option<&Path>, override_dir: Option<&str>) -> Value {
    let saved = root.map(load_settings).unwrap_or_default();
    let (prefs_dir, prefs_att) = parse_local_prefs_js();
    let default_dir = dirs::home_dir()
        .map(|h| h.join("Zotero"))
        .unwrap_or_default();
    let (chosen, source) = if let Some(ov) = override_dir.filter(|s| !s.is_empty()) {
        (ov.to_string(), "explicit")
    } else if let Some(s) = saved.get("zoteroDataDir").filter(|s| !s.is_empty()) {
        (s.clone(), "saved")
    } else if !prefs_dir.is_empty() {
        (prefs_dir, "prefs.js")
    } else if default_dir.join("zotero.sqlite").is_file() {
        (default_dir.to_string_lossy().to_string(), "default")
    } else {
        (String::new(), "none")
    };
    let base_att = saved
        .get("zoteroBaseAttachmentPath")
        .filter(|s| !s.is_empty())
        .cloned()
        .unwrap_or(prefs_att);
    let db_exists = !chosen.is_empty() && Path::new(&chosen).join("zotero.sqlite").is_file();
    json!({
        "found": db_exists,
        "dataDir": chosen,
        "baseAttachmentPath": base_att,
        "source": source,
        "desktopApiOnline": ping_desktop_api()
    })
}

fn open_read_only(db_path: &Path) -> Res<(Connection, Option<PathBuf>)> {
    if !db_path.is_file() {
        return Err(ZOTERO_ERROR.into());
    }
    let try_open = |p: &Path| -> Option<Connection> {
        let normalized = p.to_string_lossy().replace('\\', "/");
        let uri = if normalized.starts_with('/') {
            format!("file:{}?mode=ro", normalized.replace(' ', "%20"))
        } else {
            format!("file:/{}?mode=ro", normalized.replace(' ', "%20"))
        };
        let conn = Connection::open_with_flags(
            &uri,
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_URI,
        )
        .ok()?;
        conn.execute_batch("PRAGMA query_only=ON;").ok()?;
        let _: i64 = conn.query_row("SELECT count(*) FROM items LIMIT 1", [], |r| r.get(0)).ok()?;
        Some(conn)
    };
    if let Some(c) = try_open(db_path) {
        return Ok((c, None));
    }
    let stage = std::env::temp_dir().join(format!("ConField-ZotRO-{}", Uuid::new_v4()));
    ensure_private_dir(&stage)?;
    let dst = stage.join("zotero.sqlite");
    let copy_res: Res<Connection> = (|| {
        fs::copy(db_path, &dst).map_err(|_| ZOTERO_ERROR.to_string())?;
        for suffix in ["-wal", "-shm"] {
            let side = PathBuf::from(format!("{}{}", db_path.to_string_lossy(), suffix));
            if side.exists() {
                let _ = fs::copy(&side, PathBuf::from(format!("{}{}", dst.to_string_lossy(), suffix)));
            }
        }
        try_open(&dst).ok_or_else(|| ZOTERO_ERROR.to_string())
    })();
    match copy_res {
        Ok(c) => Ok((c, Some(stage))),
        Err(e) => {
            let _ = fs::remove_dir_all(&stage);
            Err(e)
        }
    }
}

fn extract_year(date_str: &str) -> Option<i32> {
    let rx = Regex::new(r"(?:19|20)\d{2}").unwrap();
    rx.find(date_str).and_then(|m| m.as_str().parse::<i32>().ok())
}

fn extract_citekey(extra: &str) -> String {
    for line in extra.lines() {
        let t = line.trim();
        if t.to_lowercase().starts_with("citation key:") {
            return t["citation key:".len()..].trim().to_string();
        }
    }
    String::new()
}

pub fn pull_preview(
    data_dir: &str,
    base_attachment_path: &str,
    collection_filter: &str,
    limit: usize,
) -> Res<Value> {
    let dir = Path::new(data_dir);
    let db_path = dir.join("zotero.sqlite");
    let (conn, temp_stage) = open_read_only(&db_path)?;
    let result = (|| -> Res<Value> {
        let collections: Vec<Value> = conn
            .prepare("SELECT collectionID, collectionName FROM collections ORDER BY collectionName")
            .and_then(|mut s| {
                let rows = s.query_map([], |r| {
                    Ok(json!({
                        "id": r.get::<_, i64>(0)?.to_string(),
                        "name": r.get::<_, String>(1)?
                    }))
                })?;
                rows.collect::<Result<Vec<_>, _>>()
            })
            .unwrap_or_default();

        let total_count: i64 = conn
            .query_row(
                "SELECT count(*) FROM items i
                 JOIN itemTypes it ON i.itemTypeID = it.itemTypeID
                 WHERE it.typeName NOT IN ('attachment','note','annotation')
                   AND i.itemID NOT IN (SELECT itemID FROM deletedItems)
                   AND i.itemID NOT IN (SELECT itemID FROM feedItems)",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);

        let capped = limit.clamp(1, 5000);
        let mut item_sql = String::from(
            "SELECT i.itemID, i.key, i.libraryID, i.version, it.typeName
             FROM items i
             JOIN itemTypes it ON i.itemTypeID = it.itemTypeID
             WHERE it.typeName NOT IN ('attachment','note','annotation')
               AND i.itemID NOT IN (SELECT itemID FROM deletedItems)
               AND i.itemID NOT IN (SELECT itemID FROM feedItems)",
        );
        let item_rows: Vec<(i64, String, i64, i64, String)> = if !collection_filter.is_empty() {
            item_sql.push_str(
                " AND i.itemID IN (
                    SELECT ci.itemID FROM collectionItems ci
                    JOIN collections c ON ci.collectionID = c.collectionID
                    WHERE c.collectionName = ?1
                  ) ORDER BY i.dateModified DESC LIMIT ",
            );
            item_sql.push_str(&capped.to_string());
            let mut st = conn.prepare(&item_sql).map_err(|_| ZOTERO_ERROR.to_string())?;
            let rows = st
                .query_map([collection_filter], |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
                })
                .map_err(|_| ZOTERO_ERROR.to_string())?;
            rows.collect::<Result<Vec<_>, _>>().map_err(|_| ZOTERO_ERROR.to_string())?
        } else {
            item_sql.push_str(" ORDER BY i.dateModified DESC LIMIT ");
            item_sql.push_str(&capped.to_string());
            let mut st = conn.prepare(&item_sql).map_err(|_| ZOTERO_ERROR.to_string())?;
            let rows = st
                .query_map([], |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
                })
                .map_err(|_| ZOTERO_ERROR.to_string())?;
            rows.collect::<Result<Vec<_>, _>>().map_err(|_| ZOTERO_ERROR.to_string())?
        };

        if item_rows.is_empty() {
            return Ok(json!({
                "dataDir": data_dir,
                "totalItems": total_count,
                "collections": collections,
                "records": []
            }));
        }
        let id_list = item_rows.iter().map(|r| r.0.to_string()).collect::<Vec<_>>().join(",");

        let mut field_map: HashMap<i64, HashMap<String, String>> = HashMap::new();
        {
            let sql = format!(
                "SELECT id.itemID, f.fieldName, idv.value
                 FROM itemData id
                 JOIN fields f ON id.fieldID = f.fieldID
                 JOIN itemDataValues idv ON id.valueID = idv.valueID
                 WHERE id.itemID IN ({id_list})"
            );
            if let Ok(mut st) = conn.prepare(&sql) {
                if let Ok(rows) = st.query_map([], |r| {
                    Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?))
                }) {
                    for row in rows.flatten() {
                        field_map.entry(row.0).or_default().insert(row.1, row.2);
                    }
                }
            }
        }

        let mut creator_map: HashMap<i64, HashMap<String, Vec<Value>>> = HashMap::new();
        {
            let sql = format!(
                "SELECT ic.itemID, ct.creatorType, c.firstName, c.lastName, c.fieldMode
                 FROM itemCreators ic
                 JOIN creators c ON ic.creatorID = c.creatorID
                 JOIN creatorTypes ct ON ic.creatorTypeID = ct.creatorTypeID
                 WHERE ic.itemID IN ({id_list})
                 ORDER BY ic.itemID, ic.orderIndex"
            );
            if let Ok(mut st) = conn.prepare(&sql) {
                if let Ok(rows) = st.query_map([], |r| {
                    Ok((
                        r.get::<_, i64>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, String>(2)?,
                        r.get::<_, String>(3)?,
                        r.get::<_, i64>(4)?,
                    ))
                }) {
                    for (iid, ctype, first, last, mode) in rows.flatten() {
                        let role = if ctype == "editor" || ctype == "translator" {
                            ctype
                        } else {
                            "author".to_string()
                        };
                        let person = if mode == 1 || first.is_empty() {
                            json!({"literal": last})
                        } else {
                            json!({"family": last, "given": first})
                        };
                        creator_map.entry(iid).or_default().entry(role).or_default().push(person);
                    }
                }
            }
        }

        let mut tag_map: HashMap<i64, Vec<String>> = HashMap::new();
        if let Ok(mut st) = conn.prepare(&format!(
            "SELECT it.itemID, t.name FROM itemTags it JOIN tags t ON it.tagID = t.tagID WHERE it.itemID IN ({id_list})"
        )) {
            if let Ok(rows) = st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))) {
                for (iid, t) in rows.flatten() {
                    tag_map.entry(iid).or_default().push(t);
                }
            }
        }

        let mut col_by_item: HashMap<i64, Vec<String>> = HashMap::new();
        if let Ok(mut st) = conn.prepare(&format!(
            "SELECT ci.itemID, c.collectionName FROM collectionItems ci JOIN collections c ON ci.collectionID = c.collectionID WHERE ci.itemID IN ({id_list})"
        )) {
            if let Ok(rows) = st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))) {
                for (iid, c) in rows.flatten() {
                    col_by_item.entry(iid).or_default().push(c);
                }
            }
        }

        let mut attach_map: HashMap<i64, Vec<Value>> = HashMap::new();
        if let Ok(mut st) = conn.prepare(&format!(
            "SELECT ia.parentItemID, i.key, COALESCE(ia.path,'')
             FROM itemAttachments ia
             JOIN items i ON ia.itemID = i.itemID
             WHERE ia.parentItemID IN ({id_list})
               AND i.itemID NOT IN (SELECT itemID FROM deletedItems)
               AND (ia.contentType = 'application/pdf' OR lower(coalesce(ia.path,'')) LIKE '%.pdf')"
        )) {
            if let Ok(rows) = st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?))) {
                for (pid, att_key, raw_path) in rows.flatten() {
                    let (resolved, name) = if let Some(rel) = raw_path.strip_prefix("storage:") {
                        let p = dir.join("storage").join(&att_key).join(rel);
                        let n = Path::new(rel)
                            .file_name()
                            .and_then(|s| s.to_str())
                            .unwrap_or(&att_key)
                            .to_string();
                        (p, n)
                    } else if let Some(rel) = raw_path.strip_prefix("attachments:") {
                        if base_attachment_path.is_empty() {
                            continue;
                        }
                        let p = Path::new(base_attachment_path).join(rel);
                        let n = Path::new(rel)
                            .file_name()
                            .and_then(|s| s.to_str())
                            .unwrap_or(&att_key)
                            .to_string();
                        (p, n)
                    } else if Path::new(&raw_path).is_absolute() {
                        let p = PathBuf::from(&raw_path);
                        let n = p.file_name().and_then(|s| s.to_str()).unwrap_or(&att_key).to_string();
                        (p, n)
                    } else {
                        continue;
                    };
                    if let Ok(meta) = fs::metadata(&resolved) {
                        if meta.is_file() && meta.len() > 0 {
                            attach_map.entry(pid).or_default().push(json!({
                                "id": format!("{}.pdf", Uuid::new_v4().to_string().to_uppercase()),
                                "name": name,
                                "kind": "pdf",
                                "size": meta.len(),
                                "digest": "",
                                "storageMode": "external_zotero",
                                "zoteroAttachmentKey": att_key,
                                "externalPath": resolved.to_string_lossy()
                            }));
                        }
                    }
                }
            }
        }

        let mut records = Vec::new();
        for (iid, key, lib_id, ver, ztype) in item_rows {
            let f = field_map.get(&iid);
            let title = f
                .and_then(|m| m.get("title"))
                .map(|s| s.trim())
                .unwrap_or("");
            if title.is_empty() {
                continue;
            }
            let mut csl = serde_json::Map::new();
            csl.insert("type".into(), json!(type_map(&ztype)));
            csl.insert("title".into(), json!(title));
            if let Some(m) = f {
                for (dest, keys) in [
                    ("container-title", vec!["publicationTitle", "bookTitle", "proceedingsTitle"]),
                    ("publisher", vec!["publisher", "university"]),
                    ("publisher-place", vec!["place"]),
                    ("edition", vec!["edition"]),
                    ("volume", vec!["volume"]),
                    ("issue", vec!["issue"]),
                    ("page", vec!["pages"]),
                    ("DOI", vec!["DOI"]),
                    ("ISBN", vec!["ISBN"]),
                    ("ISSN", vec!["ISSN"]),
                    ("language", vec!["language"]),
                ] {
                    if let Some(val) = keys.iter().find_map(|k| m.get(*k)).filter(|v| !v.is_empty()) {
                        csl.insert(dest.into(), json!(val));
                    }
                }
                if let Some(u) = m.get("url").filter(|v| v.starts_with("http")) {
                    csl.insert("URL".into(), json!(u));
                }
                if let Some(ab) = m.get("abstractNote").filter(|v| !v.is_empty()) {
                    csl.insert("abstract".into(), json!(ab.chars().take(2000).collect::<String>()));
                }
                if let Some(d) = m.get("date").filter(|v| !v.is_empty()) {
                    if let Some(yr) = extract_year(d) {
                        csl.insert("issued".into(), json!({"date-parts": [[yr]]}));
                    } else {
                        csl.insert("issued".into(), json!({"literal": d}));
                    }
                }
            }
            if let Some(creators) = creator_map.get(&iid) {
                for (role, list) in creators {
                    if !list.is_empty() {
                        csl.insert(role.clone(), Value::Array(list.clone()));
                    }
                }
            }
            let citekey = f.and_then(|m| m.get("extra")).map(|s| extract_citekey(s)).unwrap_or_default();
            records.push(json!({
                "remoteKey": key,
                "libraryId": format!("user:{lib_id}"),
                "remoteVersion": ver,
                "citekey": citekey,
                "title": title,
                "folder": col_by_item.get(&iid).and_then(|v| v.first()).cloned().unwrap_or_default(),
                "tags": tag_map.get(&iid).map(|v| v.join(", ")).unwrap_or_default(),
                "csl": Value::Object(csl),
                "files": attach_map.get(&iid).cloned().unwrap_or_default()
            }));
        }

        Ok(json!({
            "dataDir": data_dir,
            "totalItems": total_count,
            "collections": collections,
            "records": records
        }))
    })();
    drop(conn);
    if let Some(st) = temp_stage {
        let _ = fs::remove_dir_all(st);
    }
    result
}

pub fn export_outbox(root: &Path, entries: &[Value]) -> Res<Value> {
    let outbox = ensure_private_dir(&root.join("Zotero-Outbox"))?;
    let name = format!("{}-confield-zotero-outbox.json", shanghai_stamp());
    let dst = outbox.join(&name);
    let payload = json!({
        "format": "ConField-Zotero-Outbox-1",
        "exportedAt": now_ms(),
        "noteTag": "ConField-Sync",
        "items": entries
    });
    let bytes = serde_json::to_vec_pretty(&payload).map_err(|e| format!("Export error: {e}"))?;
    atomic_write(&dst, &bytes)?;
    Ok(json!({
        "path": dst.to_string_lossy(),
        "name": name,
        "count": entries.len()
    }))
}
