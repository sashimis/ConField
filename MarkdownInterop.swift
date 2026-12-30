import Foundation
import CryptoKit

enum MarkdownInterop {
    private static let folderDenied = Issue("Select a dedicated sync subfolder, not a vault root or managed archive folder.")
    private static let syncError = Issue("Cannot synchronize the selected Markdown folder. Check folder permissions and try again.")
    static let forbiddenManagedNames: Set<String> = [
        "00 导航", "10 工作", "30 文档", "35 核心文档镜像",
        "40 对话", "45 Brain产物", "50 项目历程", "60 讨论与文献",
    ]

    static func validateSyncFolder(_ dir: URL) throws {
        let resolved = dir.resolvingSymlinksInPath()
        guard resolved.path == dir.standardizedFileURL.path,
              (try? resolved.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) == true else {
            throw folderDenied
        }
        if fm.fileExists(atPath: resolved.appendingPathComponent(".obsidian").path) {
            throw folderDenied
        }
        for comp in resolved.pathComponents {
            if forbiddenManagedNames.contains(comp) { throw folderDenied }
        }
    }

    static func sha256Hex(_ text: String) -> String {
        SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined()
    }

    static func deterministicFilename(title: String, id: String, citekey: String) -> String {
        let cleanCite = citekey.filter { $0.isLetter || $0.isNumber || "_-.".contains($0) }
        if !cleanCite.isEmpty { return "@\(cleanCite).md" }
        let safe = title.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: #"[/\\:*?"<>|#^\[\]]+"#, with: "-", options: .regularExpression)
            .trimmingCharacters(in: CharacterSet(charactersIn: ".- "))
        let stem = safe.isEmpty ? "note" : String(safe.prefix(48))
        return "\(stem)--\(String(id.prefix(8))).md"
    }

    private static func yamlEscape(_ v: String) -> String {
        let cleaned = v.replacingOccurrences(of: "\r\n", with: " ").replacingOccurrences(of: "\n", with: " ")
        return "\"" + cleaned.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"") + "\""
    }

    static func renderMarkdown(item: [String: Any], isCard: Bool) -> String {
        var fmLines = ["---"]
        if isCard {
            fmLines.append("card_id: \(yamlEscape(item["card_id"] as? String ?? ""))")
            fmLines.append("domain: \(yamlEscape(item["domain"] as? String ?? "research"))")
            fmLines.append("card_type: \(yamlEscape(item["card_type"] as? String ?? "concept_card"))")
            fmLines.append("status: \(yamlEscape(item["status"] as? String ?? "draft"))")
            fmLines.append("verification_tier: \(yamlEscape(item["verification_tier"] as? String ?? "T2"))")
            fmLines.append("formal_state_boundary: \(yamlEscape(item["formal_state_boundary"] as? String ?? "personal_working_note"))")
            fmLines.append("title: \(yamlEscape(item["title"] as? String ?? ""))")
            fmLines.append("updated_at: \(yamlEscape(String(item["updated_at"] as? Int64 ?? Int64(Date().timeIntervalSince1970 * 1000))))")
            fmLines.append("---")
            let body = (item["body_md"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            return fmLines.joined(separator: "\n") + "\n\n" + body + "\n"
        }
        fmLines.append("confield_id: \(yamlEscape(item["id"] as? String ?? ""))")
        fmLines.append("kind: \(yamlEscape(item["kind"] as? String ?? "note"))")
        fmLines.append("title: \(yamlEscape(item["title"] as? String ?? ""))")
        if let ck = item["citekey"] as? String, !ck.isEmpty { fmLines.append("citekey: \(yamlEscape(ck))") }
        if let zk = item["zotero_key"] as? String, !zk.isEmpty { fmLines.append("zotero_key: \(yamlEscape(zk))") }
        if let doi = item["doi"] as? String, !doi.isEmpty { fmLines.append("doi: \(yamlEscape(doi))") }
        if let tags = item["tags"] as? String, !tags.isEmpty {
            let arr = tags.split(whereSeparator: { ",，;；".contains($0) }).map { yamlEscape($0.trimmingCharacters(in: .whitespaces)) }.filter { $0 != "\"\"" }
            fmLines.append("tags: [\(arr.joined(separator: ", "))]")
        }
        fmLines.append("updated_at: \(yamlEscape(String(item["updated"] as? Int64 ?? Int64(Date().timeIntervalSince1970 * 1000))))")
        fmLines.append("---")
        let body = (item["body"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return fmLines.joined(separator: "\n") + "\n\n" + body + "\n"
    }

    static func parseFrontmatter(_ text: String) -> ([String: String], String) {
        let lines = text.components(separatedBy: "\n")
        guard lines.first?.trimmingCharacters(in: .whitespaces) == "---" else {
            return ([:], text)
        }
        var meta = [String: String]()
        var endIdx = -1
        for i in 1..<lines.count {
            if lines[i].trimmingCharacters(in: .whitespaces) == "---" {
                endIdx = i
                break
            }
            if let colon = lines[i].firstIndex(of: ":") {
                let k = lines[i][..<colon].trimmingCharacters(in: .whitespaces)
                var v = lines[i][lines[i].index(after: colon)...].trimmingCharacters(in: .whitespaces)
                if v.hasPrefix("\"") && v.hasSuffix("\"") && v.count >= 2 {
                    v = String(v.dropFirst().dropLast()).replacingOccurrences(of: "\\\"", with: "\"").replacingOccurrences(of: "\\\\", with: "\\")
                }
                if !k.isEmpty { meta[k] = v }
            }
        }
        guard endIdx > 0 else { return ([:], text) }
        let body = lines[(endIdx + 1)...].joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
        return (meta, body)
    }

    static func extractWikiLinks(_ text: String) -> [String] {
        guard let rx = try? NSRegularExpression(pattern: #"\[\[([A-Za-z0-9_-]+)(?:\|[^\]]+)?\]\]"#) else { return [] }
        let ns = text as NSString
        return rx.matches(in: text, range: NSRange(location: 0, length: ns.length)).map { ns.substring(with: $0.range(at: 1)) }
    }

    static func syncDirectory(dir: URL, items: [[String: Any]], bindings: [[String: Any]], dryRun: Bool) throws -> [String: Any] {
        try validateSyncFolder(dir)
        var bindByKey = [String: [String: Any]]()
        for b in bindings where (b["provider"] as? String) == "obsidian" {
            if let eid = b["entry_id"] as? String { bindByKey[eid] = b }
        }
        let allCardIds = Set(items.compactMap { $0["card_id"] as? String })
        var pushed = 0, pulled = 0, unchanged = 0
        var conflicts = [[String: Any]]()
        var updatesToLocal = [[String: Any]]()
        var updatedBindings = [[String: Any]]()
        var brokenLinks = [[String: String]]()

        for item in items {
            let isCard = (item["card_id"] as? String) != nil
            let id = (item["card_id"] as? String) ?? (item["id"] as? String ?? "")
            if id.isEmpty { continue }
            let title = item["title"] as? String ?? ""
            let citekey = item["citekey"] as? String ?? ""
            if isCard {
                let body = item["body_md"] as? String ?? ""
                for target in extractWikiLinks(body) where !allCardIds.contains(target) {
                    brokenLinks.append(["card_id": id, "missing": target])
                }
            }
            let existing = bindByKey[id]
            let filename = (existing?["remote_key"] as? String).flatMap { $0.isEmpty ? nil : $0 }
                ?? deterministicFilename(title: title, id: id, citekey: citekey)
            let fileURL = dir.appendingPathComponent(filename)
            let rendered = renderMarkdown(item: item, isCard: isCard)
            let localHash = sha256Hex(rendered)
            let baseHash = existing?["base_hash"] as? String ?? ""
            let fileText = try? String(contentsOf: fileURL, encoding: .utf8)
            let fileHash = fileText.map { sha256Hex($0) } ?? ""
            let nowMs = Int64(Date().timeIntervalSince1970 * 1000)

            if fileText == nil {
                if !dryRun {
                    try Data(rendered.utf8).write(to: fileURL, options: .atomic)
                }
                pushed += 1
                updatedBindings.append([
                    "id": existing?["id"] as? String ?? UUID().uuidString,
                    "entry_id": id, "provider": "obsidian", "library_id": dir.lastPathComponent,
                    "remote_key": filename, "citekey": citekey, "remote_version": 1,
                    "local_hash": localHash, "remote_hash": localHash, "base_hash": localHash,
                    "sync_state": "synced", "synced_at": nowMs,
                ])
            } else if localHash == fileHash {
                unchanged += 1
                if baseHash != localHash {
                    updatedBindings.append([
                        "id": existing?["id"] as? String ?? UUID().uuidString,
                        "entry_id": id, "provider": "obsidian", "library_id": dir.lastPathComponent,
                        "remote_key": filename, "citekey": citekey, "remote_version": 1,
                        "local_hash": localHash, "remote_hash": fileHash, "base_hash": localHash,
                        "sync_state": "synced", "synced_at": nowMs,
                    ])
                }
            } else if fileHash == baseHash {
                if !dryRun {
                    try Data(rendered.utf8).write(to: fileURL, options: .atomic)
                }
                pushed += 1
                updatedBindings.append([
                    "id": existing?["id"] as? String ?? UUID().uuidString,
                    "entry_id": id, "provider": "obsidian", "library_id": dir.lastPathComponent,
                    "remote_key": filename, "citekey": citekey, "remote_version": 1,
                    "local_hash": localHash, "remote_hash": localHash, "base_hash": localHash,
                    "sync_state": "synced", "synced_at": nowMs,
                ])
            } else if localHash == baseHash {
                let (meta, body) = parseFrontmatter(fileText ?? "")
                pulled += 1
                updatesToLocal.append([
                    "id": id, "isCard": isCard, "filename": filename,
                    "title": meta["title"] ?? title, "body": body, "fileHash": fileHash,
                ])
                updatedBindings.append([
                    "id": existing?["id"] as? String ?? UUID().uuidString,
                    "entry_id": id, "provider": "obsidian", "library_id": dir.lastPathComponent,
                    "remote_key": filename, "citekey": citekey, "remote_version": 1,
                    "local_hash": fileHash, "remote_hash": fileHash, "base_hash": fileHash,
                    "sync_state": "synced", "synced_at": nowMs,
                ])
            } else {
                let (_, diskBody) = parseFrontmatter(fileText ?? "")
                let localBody = isCard ? (item["body_md"] as? String ?? "") : (item["body"] as? String ?? "")
                conflicts.append([
                    "id": id, "isCard": isCard, "title": title, "filename": filename,
                    "localBody": localBody, "diskBody": diskBody,
                    "localHash": localHash, "fileHash": fileHash,
                ])
                updatedBindings.append([
                    "id": existing?["id"] as? String ?? UUID().uuidString,
                    "entry_id": id, "provider": "obsidian", "library_id": dir.lastPathComponent,
                    "remote_key": filename, "citekey": citekey, "remote_version": 1,
                    "local_hash": localHash, "remote_hash": fileHash, "base_hash": baseHash,
                    "sync_state": "conflict", "synced_at": nowMs,
                ])
            }
        }
        return [
            "dir": dir.path,
            "dryRun": dryRun,
            "pushed": pushed,
            "pulled": pulled,
            "unchanged": unchanged,
            "conflicts": conflicts,
            "updatesToLocal": updatesToLocal,
            "updatedBindings": updatedBindings,
            "brokenLinks": brokenLinks,
        ]
    }
}
