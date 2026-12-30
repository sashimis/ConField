import Foundation
import SQLite3
import CryptoKit

enum ZoteroBridge {
    private static let zoteroError = Issue("Cannot read the selected Zotero library. Check that zotero.sqlite exists and is readable.")
    private static let typeMap: [String: String] = [
        "journalArticle": "article-journal",
        "book": "book",
        "bookSection": "chapter",
        "thesis": "thesis",
        "conferencePaper": "paper-conference",
        "report": "report",
        "webpage": "webpage",
        "magazineArticle": "article-magazine",
        "newspaperArticle": "article-newspaper",
        "manuscript": "manuscript",
        "document": "document",
    ]

    static func settingsURL(root: URL) -> URL {
        root.appendingPathComponent("connector-settings.json")
    }

    static func loadSettings(root: URL) -> [String: String] {
        let u = settingsURL(root: root)
        guard let data = try? Data(contentsOf: u),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: String] else {
            return [:]
        }
        return obj
    }

    static func saveSettings(root: URL, patch: [String: String]) throws {
        var cur = loadSettings(root: root)
        for (k, v) in patch { cur[k] = v }
        let data = try JSONSerialization.data(withJSONObject: cur, options: [.sortedKeys])
        let u = settingsURL(root: root)
        try data.write(to: u, options: .atomic)
        try fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: u.path)
    }

    private static func parsePrefsJS() -> (dataDir: String, baseAttachmentPath: String) {
        let profilesDir = fm.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Zotero/Profiles")
        guard let entries = try? fm.contentsOfDirectory(at: profilesDir, includingPropertiesForKeys: nil) else {
            return ("", "")
        }
        var useDataDir = false
        var dataDir = ""
        var baseAttachment = ""
        let prefRe = try? NSRegularExpression(pattern: #"user_pref\("([^"]+)",\s*(true|false|"((?:\\.|[^"\\])*)")\);"#)
        for prof in entries.sorted(by: { $0.lastPathComponent < $1.lastPathComponent }) {
            let prefs = prof.appendingPathComponent("prefs.js")
            guard let text = try? String(contentsOf: prefs, encoding: .utf8), let rx = prefRe else { continue }
            let ns = text as NSString
            let matches = rx.matches(in: text, range: NSRange(location: 0, length: ns.length))
            for m in matches {
                let key = ns.substring(with: m.range(at: 1))
                let rawVal = ns.substring(with: m.range(at: 2))
                let strVal = m.range(at: 3).location != NSNotFound
                    ? ns.substring(with: m.range(at: 3)).replacingOccurrences(of: "\\\\", with: "\\").replacingOccurrences(of: "\\\"", with: "\"")
                    : ""
                if key == "extensions.zotero.useDataDir" { useDataDir = (rawVal == "true") }
                else if key == "extensions.zotero.dataDir" && !strVal.isEmpty { dataDir = strVal }
                else if key == "extensions.zotero.baseAttachmentPath" && !strVal.isEmpty { baseAttachment = strVal }
            }
            if !dataDir.isEmpty || !baseAttachment.isEmpty { break }
        }
        return (useDataDir ? dataDir : "", baseAttachment)
    }

    static func discover(root: URL?, overrideDir: String? = nil) -> [String: Any] {
        let saved = root.map { loadSettings(root: $0) } ?? [:]
        let prefs = parsePrefsJS()
        let defaultDir = fm.homeDirectoryForCurrentUser.appendingPathComponent("Zotero").path
        var chosen = ""
        var source = "none"
        if let ov = overrideDir, !ov.isEmpty {
            chosen = ov; source = "explicit"
        } else if let s = saved["zoteroDataDir"], !s.isEmpty {
            chosen = s; source = "saved"
        } else if !prefs.dataDir.isEmpty {
            chosen = prefs.dataDir; source = "prefs.js"
        } else if fm.fileExists(atPath: URL(fileURLWithPath: defaultDir).appendingPathComponent("zotero.sqlite").path) {
            chosen = defaultDir; source = "default"
        }
        let baseAtt = !(saved["zoteroBaseAttachmentPath"] ?? "").isEmpty
            ? (saved["zoteroBaseAttachmentPath"] ?? "")
            : prefs.baseAttachmentPath
        let dbExists = !chosen.isEmpty && fm.fileExists(atPath: URL(fileURLWithPath: chosen).appendingPathComponent("zotero.sqlite").path)
        return [
            "found": dbExists,
            "dataDir": chosen,
            "baseAttachmentPath": baseAtt,
            "source": source,
            "desktopApiOnline": pingDesktopAPI(),
        ]
    }

    static func pingDesktopAPI() -> Bool {
        guard let url = URL(string: "http://127.0.0.1:23119/connector/ping") else { return false }
        var req = URLRequest(url: url)
        req.timeoutInterval = 0.4
        let sem = DispatchSemaphore(value: 0)
        var ok = false
        let task = URLSession(configuration: .ephemeral).dataTask(with: req) { _, resp, _ in
            if let http = resp as? HTTPURLResponse, (200..<300).contains(http.statusCode) { ok = true }
            sem.signal()
        }
        task.resume()
        _ = sem.wait(timeout: .now() + 0.5)
        return ok
    }

    private static func query(_ db: OpaquePointer, _ sql: String, _ args: [String] = []) throws -> [[String]] {
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { throw zoteroError }
        defer { sqlite3_finalize(stmt) }
        let transient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
        for (i, a) in args.enumerated() {
            guard sqlite3_bind_text(stmt, Int32(i + 1), a, -1, transient) == SQLITE_OK else { throw zoteroError }
        }
        var out = [[String]]()
        while true {
            let rc = sqlite3_step(stmt)
            if rc == SQLITE_DONE { return out }
            if rc == SQLITE_ROW {
                out.append((0..<sqlite3_column_count(stmt)).map {
                    guard let p = sqlite3_column_text(stmt, $0) else { return "" }
                    return String(cString: p)
                })
            } else {
                throw zoteroError
            }
        }
    }

    // Strict read-only open; falls back to an isolated temporary snapshot if Zotero holds a WAL lock.
    private static func openReadOnly(_ dbURL: URL) throws -> (OpaquePointer, URL?) {
        guard fm.fileExists(atPath: dbURL.path) else { throw zoteroError }
        func tryOpen(_ u: URL) -> OpaquePointer? {
            let uri = "file:" + u.path.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed)! + "?mode=ro"
            var db: OpaquePointer?
            guard sqlite3_open_v2(uri, &db, SQLITE_OPEN_READONLY | SQLITE_OPEN_URI, nil) == SQLITE_OK, let handle = db else {
                if db != nil { sqlite3_close(db) }
                return nil
            }
            if (try? query(handle, "PRAGMA query_only=ON")) == nil || (try? query(handle, "SELECT count(*) FROM items LIMIT 1")) == nil {
                sqlite3_close(handle)
                return nil
            }
            return handle
        }
        if let direct = tryOpen(dbURL) { return (direct, nil) }
        let stage = fm.temporaryDirectory.appendingPathComponent("ConField-ZotRO-\(UUID().uuidString)")
        try fm.createDirectory(at: stage, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let dst = stage.appendingPathComponent("zotero.sqlite")
        do {
            try fm.copyItem(at: dbURL, to: dst)
            for suffix in ["-wal", "-shm"] {
                let side = URL(fileURLWithPath: dbURL.path + suffix)
                if fm.fileExists(atPath: side.path) {
                    try? fm.copyItem(at: side, to: URL(fileURLWithPath: dst.path + suffix))
                }
            }
            guard let snap = tryOpen(dst) else { throw zoteroError }
            return (snap, stage)
        } catch {
            try? fm.removeItem(at: stage)
            throw zoteroError
        }
    }

    private static func extractYear(_ dateStr: String) -> Int? {
        guard let rx = try? NSRegularExpression(pattern: #"(?:19|20)\d{2}"#) else { return nil }
        let ns = dateStr as NSString
        guard let m = rx.firstMatch(in: dateStr, range: NSRange(location: 0, length: ns.length)) else { return nil }
        return Int(ns.substring(with: m.range))
    }

    private static func extractCitekey(_ extra: String) -> String {
        for line in extra.components(separatedBy: .newlines) {
            let trimmed = line.trimmingCharacters(in: .whitespaces)
            if trimmed.lowercased().hasPrefix("citation key:") {
                return trimmed.dropFirst("citation key:".count).trimmingCharacters(in: .whitespaces)
            }
        }
        return ""
    }

    static func pullPreview(dataDir: String, baseAttachmentPath: String = "", collectionFilter: String = "", limit: Int = 500) throws -> [String: Any] {
        let dirURL = URL(fileURLWithPath: dataDir)
        let dbURL = dirURL.appendingPathComponent("zotero.sqlite")
        let (db, tempStage) = try openReadOnly(dbURL)
        defer {
            sqlite3_close(db)
            if let st = tempStage { try? fm.removeItem(at: st) }
        }
        let colRows = (try? query(db, "SELECT collectionID, collectionName FROM collections ORDER BY collectionName")) ?? []
        let collections = colRows.map { ["id": $0[0], "name": $0[1]] }

        let totalRow = try query(db, """
            SELECT count(*) FROM items i
            JOIN itemTypes it ON i.itemTypeID = it.itemTypeID
            WHERE it.typeName NOT IN ('attachment','note','annotation')
              AND i.itemID NOT IN (SELECT itemID FROM deletedItems)
              AND i.itemID NOT IN (SELECT itemID FROM feedItems)
            """)
        let totalCount = Int(totalRow.first?.first ?? "0") ?? 0

        let capped = max(1, min(limit, 5000))
        var itemSQL = """
            SELECT i.itemID, i.key, i.libraryID, i.version, it.typeName, i.dateModified
            FROM items i
            JOIN itemTypes it ON i.itemTypeID = it.itemTypeID
            WHERE it.typeName NOT IN ('attachment','note','annotation')
              AND i.itemID NOT IN (SELECT itemID FROM deletedItems)
              AND i.itemID NOT IN (SELECT itemID FROM feedItems)
            """
        var args = [String]()
        if !collectionFilter.isEmpty {
            itemSQL += """
              AND i.itemID IN (
                SELECT ci.itemID FROM collectionItems ci
                JOIN collections c ON ci.collectionID = c.collectionID
                WHERE c.collectionName = ?
              )
            """
            args.append(collectionFilter)
        }
        itemSQL += " ORDER BY i.dateModified DESC LIMIT \(capped)"
        let itemRows = try query(db, itemSQL, args)
        if itemRows.isEmpty {
            return ["dataDir": dataDir, "totalItems": totalCount, "collections": collections, "records": []]
        }
        let idList = itemRows.map { $0[0] }.joined(separator: ",")

        var fieldMap = [String: [String: String]]()
        for r in try query(db, """
            SELECT id.itemID, f.fieldName, idv.value
            FROM itemData id
            JOIN fields f ON id.fieldID = f.fieldID
            JOIN itemDataValues idv ON id.valueID = idv.valueID
            WHERE id.itemID IN (\(idList))
            """) {
            var cur = fieldMap[r[0]] ?? [:]
            cur[r[1]] = r[2]
            fieldMap[r[0]] = cur
        }

        var creatorMap = [String: [String: [[String: String]]]]()
        for r in (try? query(db, """
            SELECT ic.itemID, ct.creatorType, c.firstName, c.lastName, c.fieldMode
            FROM itemCreators ic
            JOIN creators c ON ic.creatorID = c.creatorID
            JOIN creatorTypes ct ON ic.creatorTypeID = ct.creatorTypeID
            WHERE ic.itemID IN (\(idList))
            ORDER BY ic.itemID, ic.orderIndex
            """)) ?? [] {
            let role = ["editor", "translator"].contains(r[1]) ? r[1] : "author"
            let person: [String: String] = r[4] == "1" || r[2].isEmpty
                ? ["literal": r[3]]
                : ["family": r[3], "given": r[2]]
            var byRole = creatorMap[r[0]] ?? [:]
            byRole[role, default: []].append(person)
            creatorMap[r[0]] = byRole
        }

        var tagMap = [String: [String]]()
        for r in (try? query(db, """
            SELECT it.itemID, t.name FROM itemTags it
            JOIN tags t ON it.tagID = t.tagID
            WHERE it.itemID IN (\(idList))
            """)) ?? [] {
            tagMap[r[0], default: []].append(r[1])
        }

        var colByItem = [String: [String]]()
        for r in (try? query(db, """
            SELECT ci.itemID, c.collectionName FROM collectionItems ci
            JOIN collections c ON ci.collectionID = c.collectionID
            WHERE ci.itemID IN (\(idList))
            """)) ?? [] {
            colByItem[r[0], default: []].append(r[1])
        }

        var attachMap = [String: [[String: Any]]]()
        for r in (try? query(db, """
            SELECT ia.parentItemID, i.key, ia.path, ia.contentType
            FROM itemAttachments ia
            JOIN items i ON ia.itemID = i.itemID
            WHERE ia.parentItemID IN (\(idList))
              AND i.itemID NOT IN (SELECT itemID FROM deletedItems)
              AND (ia.contentType = 'application/pdf' OR lower(coalesce(ia.path,'')) LIKE '%.pdf')
            """)) ?? [] {
            let parentId = r[0], attKey = r[1], rawPath = r[2]
            var resolved = ""
            var name = attKey + ".pdf"
            if rawPath.hasPrefix("storage:") {
                let rel = String(rawPath.dropFirst("storage:".count))
                name = URL(fileURLWithPath: rel).lastPathComponent
                resolved = dirURL.appendingPathComponent("storage/\(attKey)/\(rel)").path
            } else if rawPath.hasPrefix("attachments:"), !baseAttachmentPath.isEmpty {
                let rel = String(rawPath.dropFirst("attachments:".count))
                name = URL(fileURLWithPath: rel).lastPathComponent
                resolved = URL(fileURLWithPath: baseAttachmentPath).appendingPathComponent(rel).path
            } else if rawPath.hasPrefix("/") {
                name = URL(fileURLWithPath: rawPath).lastPathComponent
                resolved = rawPath
            }
            if !resolved.isEmpty, fm.fileExists(atPath: resolved),
               let sz = (try? URL(fileURLWithPath: resolved).resourceValues(forKeys: [.fileSizeKey]).fileSize), sz > 0 {
                attachMap[parentId, default: []].append([
                    "id": UUID().uuidString + ".pdf",
                    "name": name,
                    "kind": "pdf",
                    "size": sz,
                    "digest": "",
                    "storageMode": "external_zotero",
                    "zoteroAttachmentKey": attKey,
                    "externalPath": resolved,
                ])
            }
        }

        var records = [[String: Any]]()
        for row in itemRows {
            let itemId = row[0], key = row[1], libId = row[2], ver = Int(row[3]) ?? 0, zType = row[4]
            let f = fieldMap[itemId] ?? [:]
            let title = (f["title"] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if title.isEmpty { continue }
            var csl: [String: Any] = [
                "type": typeMap[zType] ?? "document",
                "title": title,
            ]
            if let pub = f["publicationTitle"] ?? f["bookTitle"] ?? f["proceedingsTitle"], !pub.isEmpty { csl["container-title"] = pub }
            if let v = f["publisher"] ?? f["university"], !v.isEmpty { csl["publisher"] = v }
            if let v = f["place"], !v.isEmpty { csl["publisher-place"] = v }
            if let v = f["edition"], !v.isEmpty { csl["edition"] = v }
            if let v = f["volume"], !v.isEmpty { csl["volume"] = v }
            if let v = f["issue"], !v.isEmpty { csl["issue"] = v }
            if let v = f["pages"], !v.isEmpty { csl["page"] = v }
            if let v = f["DOI"], !v.isEmpty { csl["DOI"] = v }
            if let v = f["ISBN"], !v.isEmpty { csl["ISBN"] = v }
            if let v = f["ISSN"], !v.isEmpty { csl["ISSN"] = v }
            if let v = f["url"], v.hasPrefix("http") { csl["URL"] = v }
            if let v = f["language"], !v.isEmpty { csl["language"] = v }
            if let v = f["abstractNote"], !v.isEmpty { csl["abstract"] = String(v.prefix(2000)) }
            if let d = f["date"], !d.isEmpty {
                if let yr = extractYear(d) { csl["issued"] = ["date-parts": [[yr]]] }
                else { csl["issued"] = ["literal": d] }
            }
            if let creators = creatorMap[itemId] {
                for (role, list) in creators where !list.isEmpty { csl[role] = list }
            }
            let citekey = extractCitekey(f["extra"] ?? "")
            records.append([
                "remoteKey": key,
                "libraryId": "user:\(libId)",
                "remoteVersion": ver,
                "citekey": citekey,
                "title": title,
                "folder": (colByItem[itemId] ?? []).first ?? "",
                "tags": (tagMap[itemId] ?? []).joined(separator: ", "),
                "csl": csl,
                "files": attachMap[itemId] ?? [],
            ])
        }
        return [
            "dataDir": dataDir,
            "totalItems": totalCount,
            "collections": collections,
            "records": records,
        ]
    }

    static func exportOutbox(root: URL, entries: [[String: Any]]) throws -> [String: Any] {
        let outbox = try folder(root.appendingPathComponent("Zotero-Outbox"))
        let fmt = DateFormatter()
        fmt.dateFormat = "yyyyMMdd-HHmmss"
        fmt.timeZone = TimeZone(identifier: "Asia/Shanghai")
        let name = "\(fmt.string(from: Date()))-confield-zotero-outbox.json"
        let dst = outbox.appendingPathComponent(name)
        let payload: [String: Any] = [
            "format": "ConField-Zotero-Outbox-1",
            "exportedAt": Int64(Date().timeIntervalSince1970 * 1000),
            "noteTag": "ConField-Sync",
            "items": entries,
        ]
        let bytes = try JSONSerialization.data(withJSONObject: payload, options: [.prettyPrinted, .sortedKeys])
        try bytes.write(to: dst, options: .atomic)
        try fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: dst.path)
        return ["path": dst.path, "name": name, "count": entries.count]
    }
}
