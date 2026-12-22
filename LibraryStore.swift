import Foundation
import SQLite3

// Course records stay out of the general-purpose text index. Only explicit library entries are indexed.
final class LibraryStore {
    static let format=5
    private var db: OpaquePointer?
    private var checkedEmpty=false
    private let root: URL
    private let transient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
    private let problem = Issue("Cannot open or save the personal library. Back up the workspace and check disk space.")
    private let newerProblem = Issue("This workspace was created by a newer version of ConField. Update the app before opening it.")

    init(_ root:URL) throws {
        self.root = root
        let file=root.appendingPathComponent("ConField.sqlite")
        let path=file.path
        guard file.resolvingSymlinksInPath().path==path else{throw problem}
        if !fm.fileExists(atPath:path) {
            for name in ["Sources","材料","Backups","previous.json","ConField.sqlite-wal","ConField.sqlite-journal"] where fm.fileExists(atPath:root.appendingPathComponent(name).path){throw problem}
        }
        guard sqlite3_open_v2(path,&db,SQLITE_OPEN_READWRITE|SQLITE_OPEN_CREATE|SQLITE_OPEN_FULLMUTEX,nil)==SQLITE_OK else{throw problem}
        try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:path)
        try run("PRAGMA foreign_keys=ON")
        try run("PRAGMA synchronous=FULL")
        let version=try run("PRAGMA user_version").first?.first ?? ""
        if let numeric=Int(version),numeric>Self.format {throw newerProblem}
        guard Int(version) != nil else{throw problem}
        if version=="0" {
            try transaction {
                for sql in [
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
                    "PRAGMA user_version=\(Self.format)"
                ] {try run(sql)}
            }
        } else if version=="1" || version=="2" {
            try migrateToV3(from:version)
        } else if version != String(Self.format) {
            try validate()
            _ = try load()
            let b=try folder(root.appendingPathComponent("Backups"))
            try backupDatabase(to:b.appendingPathComponent("ConField-schema"+version+"-"+UUID().uuidString+".sqlite").path)
            try transaction {try run("PRAGMA user_version=\(Self.format)")}
        }
    }
    deinit{if db != nil{sqlite3_close(db)}}

    func backupDatabase(to destPath:String)throws{
        var dest:OpaquePointer?
        guard sqlite3_open_v2(destPath,&dest,SQLITE_OPEN_READWRITE|SQLITE_OPEN_CREATE,nil)==SQLITE_OK else{throw problem}
        defer{sqlite3_close(dest)}
        try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:destPath)
        guard let bk=sqlite3_backup_init(dest,"main",db,"main") else{throw problem}
        let rc=sqlite3_backup_step(bk,-1)
        let fin=sqlite3_backup_finish(bk)
        guard rc==SQLITE_DONE && fin==SQLITE_OK else{throw problem}
    }

    private func migrateToV3(from version:String)throws{
        let backups=try folder(root.appendingPathComponent("Backups"))
        let fmt=DateFormatter();fmt.dateFormat="yyyyMMdd-HHmmss";fmt.timeZone=TimeZone(identifier:"Asia/Shanghai")
        let backupURL=backups.appendingPathComponent("ConField-schema\(version)-\(fmt.string(from:Date()))-\(UUID().uuidString.prefix(6)).sqlite")
        try backupDatabase(to:backupURL.path)
        var tables=["preferences","projects","drafts","entries","revisions","links","attachments"]
        if version=="2"{tables.append("profile_fields")}
        var beforeCounts=[String:String]()
        for t in tables{beforeCounts[t]=try run("SELECT count(*) FROM \(t)").first?.first ?? "0"}
        try transaction{
            if version=="1"{
                try run("CREATE TABLE IF NOT EXISTS profile_fields(field_id TEXT PRIMARY KEY, value TEXT NOT NULL, provenance TEXT NOT NULL, confirmed_at INTEGER NOT NULL)")
            }
            for sql in [
                "CREATE TABLE IF NOT EXISTS courses(id TEXT PRIMARY KEY, body TEXT NOT NULL, ord INTEGER NOT NULL)",
                "CREATE TABLE IF NOT EXISTS offerings(id TEXT PRIMARY KEY, course TEXT NOT NULL REFERENCES courses(id), body TEXT NOT NULL, ord INTEGER NOT NULL)",
                "CREATE TABLE IF NOT EXISTS lessons(id TEXT PRIMARY KEY, offering TEXT NOT NULL REFERENCES offerings(id), body TEXT NOT NULL, ord INTEGER NOT NULL)",
                "CREATE TABLE IF NOT EXISTS teaching_links(offering TEXT NOT NULL REFERENCES offerings(id), lesson TEXT NOT NULL, entry TEXT NOT NULL REFERENCES entries(id), role TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(offering,lesson,entry,role))",
                "CREATE INDEX IF NOT EXISTS lessons_by_offering ON lessons(offering,ord)",
                "CREATE INDEX IF NOT EXISTS terms_by_course ON offerings(course,ord)"
            ]{try run(sql)}
            if let line=try run("SELECT body FROM preferences WHERE id=1").first {
                var pref=try decode(line[0])
                if (pref["schema"] as? String)=="confield15" {
                    pref["schema"]="confield16"
                    try run("UPDATE preferences SET body=? WHERE id=1",[try encode(pref)])
                }
            }
            try run("PRAGMA user_version=\(Self.format)")
            guard try run("PRAGMA integrity_check").first?.first=="ok",
                  try run("PRAGMA foreign_key_check").isEmpty else{throw problem}
            for (t,expected) in beforeCounts{
                guard (try run("SELECT count(*) FROM \(t)").first?.first ?? "")==expected else{throw problem}
            }
        }
    }

    // A safety copy includes the catalog and only those files this operation can remove.
    func checkpoint(_ reason:String,files:[[String:String]] = [],record:[String:String] = [:])throws->String{
        guard ["merge","remove","draft","course","term","session","template","restore"].contains(reason) else{throw problem}
        let base=root.appendingPathComponent("Backups")
        guard base.standardizedFileURL.path==base.resolvingSymlinksInPath().path else{throw problem}
        let fmt=DateFormatter();fmt.dateFormat="yyyyMMdd-HHmmss";fmt.timeZone=TimeZone(identifier:"Asia/Shanghai")
        let name="\(fmt.string(from:Date()))-\(reason)-\(UUID().uuidString)"
        let dest=try folder(base.appendingPathComponent(name))
        do{
            try backupDatabase(to:dest.appendingPathComponent("ConField.sqlite").path)
            for f in files{
                guard let owner=f["owner"],UUID(uuidString:owner) != nil,let file=f["id"],let digest=f["digest"] else{throw problem}
                let src=try asset(file,root.appendingPathComponent("Sources/"+owner))
                let dir=try folder(dest.appendingPathComponent("Sources/"+owner))
                let target=try asset(file,dir)
                try fm.copyItem(at:src,to:target)
                try fm.setAttributes([.posixPermissions:0o600],ofItemAtPath:target.path)
                guard try transfer(target)==digest else{throw Issue("Source link changed. Import the file again.")}
            }
            if !record.isEmpty {
                try JSONSerialization.data(withJSONObject:record).write(to:dest.appendingPathComponent("action.json"),options:.atomic)
            }
            return name
        }catch{
            try? fm.removeItem(at:dest)
            throw error
        }
    }
    @discardableResult private func run(_ sql:String,_ args:[String]=[])throws->[[String]]{
        var stmt:OpaquePointer?
        guard sqlite3_prepare_v2(db,sql,-1,&stmt,nil)==SQLITE_OK else{throw problem}
        defer{sqlite3_finalize(stmt)}
        for (i,v) in args.enumerated(){
            guard sqlite3_bind_text(stmt,Int32(i+1),v,-1,transient)==SQLITE_OK else{throw problem}
        }
        var rows=[[String]]()
        while true{
            switch sqlite3_step(stmt){
            case SQLITE_DONE:return rows
            case SQLITE_ROW:
                rows.append((0..<sqlite3_column_count(stmt)).map{
                    guard let ptr=sqlite3_column_text(stmt,$0) else{return ""}
                    return String(cString:ptr)
                })
            default:throw problem
            }
        }
    }
    private func transaction(_ work:()throws->Void)throws{
        try run("BEGIN IMMEDIATE")
        do{try work();try run("COMMIT")}catch{_ = try? run("ROLLBACK");throw error}
    }
    typealias Object=[String:Any]
    private func encode(_ value:Any)throws->String{
        String(decoding:try JSONSerialization.data(withJSONObject:value,options:[.sortedKeys]),as:UTF8.self)
    }
    private func decode(_ raw:String)throws->Object{
        guard let obj=try JSONSerialization.jsonObject(with:Data(raw.utf8)) as? Object else{throw problem}
        return obj
    }
    func validate()throws{
        guard try run("PRAGMA integrity_check").first?.first=="ok",
              try run("PRAGMA foreign_key_check").isEmpty else{throw problem}
    }
    // A missing header is safe only in a genuinely unused database.
    private func header()throws->Object?{
        if let line=try run("SELECT body FROM preferences WHERE id=1").first{
            let obj=try decode(line[0])
            guard let schema=obj["schema"] as? String,["confield15","confield16"].contains(schema) else{throw problem}
            return obj
        }
        for table in ["projects","drafts","entries","attachments","revisions","profile_fields","courses","offerings","lessons","links","teaching_links","search_index","preferences"]{
            guard try run("SELECT 1 FROM "+table+" LIMIT 1").isEmpty else{throw problem}
        }
        if checkedEmpty{return nil}
        for name in ["Sources","材料","previous.json","Backups"]{
            let path=root.appendingPathComponent(name)
            if fm.fileExists(atPath:path.path){
                // Empty staging folders can exist before the first successful import.
                if name=="Sources" || name=="材料" {
                    let rows=try fm.contentsOfDirectory(atPath:path.path)
                    if rows.isEmpty {continue}
                }
                if name=="Backups",try fm.contentsOfDirectory(atPath:path.path).allSatisfy({$0.contains("-merge-") || $0.hasPrefix("ConField-schema")}){continue}
                throw problem
            }
        }
        checkedEmpty=true
        return nil
    }
    func load()throws->String{
        guard var obj=try header() else{return ""}

        if (obj["schema"] as? String)=="confield15" {obj["schema"]="confield16"}
        var profile=Object()
        for r in try run("SELECT field_id,value,provenance,confirmed_at FROM profile_fields"){
            profile[r[0]]=["value":r[1],"source":r[2],"confirmed":Int64(r[3]) ?? 0] as Object
        }
        obj["profile"]=profile
        obj["courses"]=try run("SELECT id,body FROM courses ORDER BY ord").map{row -> Object in
            var c=try decode(row[1])
            c["terms"]=try run("SELECT id,body FROM offerings WHERE course=? ORDER BY ord",[row[0]]).map{t -> Object in
                var term=try decode(t[1])
                term["lessons"]=try run("SELECT body FROM lessons WHERE offering=? ORDER BY ord",[t[0]]).map{try decode($0[0])}
                term["links"]=try run("SELECT body FROM teaching_links WHERE offering=? ORDER BY rowid",[t[0]]).map{try decode($0[0])}
                return term
            }
            return c
        }
        obj["entries"]=try run("SELECT body FROM entries ORDER BY rowid DESC").map{try decode($0[0])}
        obj["projects"]=try run("SELECT id,body FROM projects ORDER BY ord").map{row -> Object in
            var p=try decode(row[1])
            p["docs"]=try run("SELECT body FROM drafts WHERE project=? ORDER BY ord",[row[0]]).map{try decode($0[0])}
            p["pins"]=try run("SELECT entry FROM links WHERE project=? ORDER BY rowid",[row[0]]).map{$0[0]}
            return p
        }
        return try encode(obj)
    }
    private func validID(_ o:Object)throws->String{
        guard let id=o["id"] as? String,UUID(uuidString:id) != nil else{throw problem}
        return id
    }
    func save(_ raw:String,removing:Bool=false)throws{
        var obj=try decode(raw)
        guard obj["schema"] as? String=="confield16",let projects=obj.removeValue(forKey:"projects") as? [Object],let entries=obj.removeValue(forKey:"entries") as? [Object],let courses=obj.removeValue(forKey:"courses") as? [Object] else{throw problem}
        var removedFiles=[(String,String)]()
        var removedDirs=[String]()
        try transaction {
            if let line=try run("SELECT body FROM preferences WHERE id=1").first{
                guard (try decode(line[0]))["schema"] as? String=="confield16" else{throw problem}
            }else{
                for table in ["projects","entries","courses","drafts","attachments","profile_fields"]{
                    guard try run("SELECT 1 FROM "+table+" LIMIT 1").isEmpty else{throw problem}
                }
            }
            checkedEmpty=false
            if let profile=obj.removeValue(forKey:"profile") as? [String:Object] {
                // Only manually confirmed teacher attributes. Never feed these into search_index.
                let allowed=["teacher.name","teacher.institution","teacher.department","teacher.position","teacher.interests"]
                for field in allowed{
                    guard let f=profile[field],let value=f["value"] as? String,let date=f["confirmed"] as? NSNumber else{continue}
                    try run("INSERT OR REPLACE INTO profile_fields VALUES(?,?,?,?)",[field,value,"manual",date.stringValue])
                }
            }
            try run("INSERT OR REPLACE INTO preferences VALUES(1,?)",[try encode(obj)])
            var liveEntries=Set<String>()
            for e in entries{
                let id=try validID(e),json=try encode(e)
                guard liveEntries.insert(id).inserted,
                      let kind=e["kind"] as? String,["reference","note","teaching","policy"].contains(kind),
                      let title=e["title"] as? String else{throw problem}
                let unchanged=(try run("SELECT body FROM entries WHERE id=?",[id]).first?.first == json)
                if !unchanged{
                    try run("INSERT INTO entries VALUES(?,?,?,?,1) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,title=excluded.title,body=excluded.body,revision=revision+1",[id,kind,title,json])
                    try run("INSERT INTO revisions SELECT id,revision,body FROM entries WHERE id=?",[id])
                }
                let files=e["files"] as? [Object] ?? []
                var liveFiles=Set<String>()
                for f in files{
                    guard let key=f["id"] as? String,let sha=f["digest"] as? String else{throw problem}
                    liveFiles.insert(key)
                    if !unchanged{
                        try run("INSERT OR IGNORE INTO attachments VALUES(?,?,?,?)",[key,id,sha,try encode(f)])
                    }
                }
                for row in try run("SELECT id FROM attachments WHERE entry=?",[id]) where !liveFiles.contains(row[0]){
                    guard removing else{throw problem}
                    try run("DELETE FROM search_index WHERE entry=? AND attachment=?",[id,row[0]])
                    try run("DELETE FROM attachments WHERE id=? AND entry=?",[row[0],id])
                    removedFiles.append((id,row[0]))
                }
                if !unchanged{
                    try run("DELETE FROM search_index WHERE entry=? AND attachment='' ",[id])
                    let fields=["title","tags","folder","body","search","date","issuer"].compactMap{e[$0] as? String}
                    try run("INSERT INTO search_index VALUES(?,'',0,?)",[id,fields.joined(separator:"\n")])
                }
            }
            try saveCourses(courses,entries:liveEntries,removing:removing)
            var liveProjects=Set<String>(),allDrafts=Set<String>()
            for (index,var p) in projects.enumerated(){
                let id=try validID(p)
                guard !liveEntries.contains(id),liveProjects.insert(id).inserted,
                      let drafts=p.removeValue(forKey:"docs") as? [Object] else{throw problem}
                let pins=(p.removeValue(forKey:"pins") as? [String] ?? []).filter{liveEntries.contains($0)}
                try run("INSERT INTO projects VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,ord=excluded.ord",[id,try encode(p),String(index)])
                try run("DELETE FROM links WHERE project=?",[id])
                var seenPins=Set<String>()
                for pin in pins where seenPins.insert(pin).inserted{try run("INSERT INTO links VALUES(?,?)",[id,pin])}
                var liveDrafts=Set<String>()
                for (i,d) in drafts.enumerated(){
                    let did=try validID(d)
                    guard allDrafts.insert(did).inserted,liveDrafts.insert(did).inserted else{throw problem}
                    try run("INSERT INTO drafts VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,ord=excluded.ord WHERE body!=excluded.body OR ord!=excluded.ord",[did,id,try encode(d),String(i)])
                }
                for row in try run("SELECT id FROM drafts WHERE project=?",[id]) where !liveDrafts.contains(row[0]){
                    guard removing else{throw problem}
                    try run("DELETE FROM drafts WHERE id=? AND project=?",[row[0],id])
                }
            }
            for row in try run("SELECT id FROM projects") where !liveProjects.contains(row[0]){
                guard removing else{throw problem}
                try run("DELETE FROM links WHERE project=?",[row[0]])
                try run("DELETE FROM drafts WHERE project=?",[row[0]])
                try run("DELETE FROM projects WHERE id=?",[row[0]])
                removedDirs.append(row[0])
            }
            for row in try run("SELECT id FROM entries") where !liveEntries.contains(row[0]){
                guard removing else{throw problem}
                try run("DELETE FROM links WHERE entry=?",[row[0]])
                guard try run("SELECT entry FROM teaching_links WHERE entry=? LIMIT 1",[row[0]]).isEmpty else{throw problem}
                try run("DELETE FROM search_index WHERE entry=?",[row[0]])
                try run("DELETE FROM attachments WHERE entry=?",[row[0]])
                try run("DELETE FROM revisions WHERE entry=?",[row[0]])
                try run("DELETE FROM entries WHERE id=?",[row[0]])
                removedDirs.append(row[0])
            }
        }
        // Clean orphaned copies only after the SQLite transaction commits.
        let sourcesBase=root.appendingPathComponent("Sources")
        for (owner,file) in removedFiles{
            let dir=sourcesBase.appendingPathComponent(owner)
            if let u=try? asset(file,dir){try? fm.removeItem(at:u)}
        }
        for owner in removedDirs where UUID(uuidString:owner) != nil{
            let dir=sourcesBase.appendingPathComponent(owner)
            if dir.standardizedFileURL.path==dir.resolvingSymlinksInPath().path{
                try? fm.removeItem(at:dir)
            }
        }
    }
    private func saveCourses(_ courses:[Object],entries:Set<String>,removing:Bool)throws{
        var ids=Set<String>()
        func unique(_ data:Object)throws->String{
            let id=try validID(data)
            guard ids.insert(id).inserted else{throw problem}
            return id
        }
        var liveCourses=Set<String>()
        for (i,var c) in courses.enumerated(){
            let course=try unique(c)
            liveCourses.insert(course)
            guard let terms=c.removeValue(forKey:"terms") as? [Object],!terms.isEmpty else{throw problem}
            try run("INSERT INTO courses VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,ord=excluded.ord WHERE body!=excluded.body OR ord!=excluded.ord",[course,try encode(c),String(i)])
            var liveTerms=Set<String>()
            for (j,var t) in terms.enumerated(){
                let term=try unique(t)
                liveTerms.insert(term)
                guard let lessons=t.removeValue(forKey:"lessons") as? [Object],!lessons.isEmpty,
                      let links=t.removeValue(forKey:"links") as? [Object] else{throw problem}
                try run("INSERT INTO offerings VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,ord=excluded.ord WHERE body!=excluded.body OR ord!=excluded.ord",[term,course,try encode(t),String(j)])
                var live=Set<String>()
                for (k,lesson) in lessons.enumerated(){
                    let key=try unique(lesson)
                    live.insert(key)
                    try run("INSERT INTO lessons VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,ord=excluded.ord WHERE body!=excluded.body OR ord!=excluded.ord",[key,term,try encode(lesson),String(k)])
                }
                let records=try links.map(encode)
                if try run("SELECT body FROM teaching_links WHERE offering=? ORDER BY rowid",[term]).map({$0[0]}) != records{
                    try run("DELETE FROM teaching_links WHERE offering=?",[term])
                    for (link,raw) in zip(links,records){
                        guard let entry=link["entry"] as? String,entries.contains(entry),
                              let lesson=link["lesson"] as? String,lesson.isEmpty || live.contains(lesson),
                              let role=link["role"] as? String,["book","outline","plan","calendar","assessment","reading"].contains(role) else{throw problem}
                        try run("INSERT INTO teaching_links VALUES(?,?,?,?,?)",[term,lesson,entry,role,raw])
                    }
                }
                for row in try run("SELECT id FROM lessons WHERE offering=?",[term]) where !live.contains(row[0]){
                    try run("DELETE FROM lessons WHERE id=? AND offering=?",[row[0],term])
                }
            }
            for row in try run("SELECT id FROM offerings WHERE course=?",[course]) where !liveTerms.contains(row[0]){
                guard removing else{throw problem}
                try run("DELETE FROM teaching_links WHERE offering=?",[row[0]])
                try run("DELETE FROM lessons WHERE offering=?",[row[0]])
                try run("DELETE FROM offerings WHERE id=? AND course=?",[row[0],course])
            }
        }
        for row in try run("SELECT id FROM courses") where !liveCourses.contains(row[0]){
            guard removing else{throw problem}
            for term in try run("SELECT id FROM offerings WHERE course=?",[row[0]]){
                try run("DELETE FROM teaching_links WHERE offering=?",[term[0]])
                try run("DELETE FROM lessons WHERE offering=?",[term[0]])
            }
            try run("DELETE FROM offerings WHERE course=?",[row[0]])
            try run("DELETE FROM courses WHERE id=?",[row[0]])
        }
    }
    func index(_ pages:[String],_ file:String,_ id:String)throws{
        guard !(try run("SELECT id FROM attachments WHERE entry=? AND id=?",[id,file])).isEmpty else{throw problem}
        try transaction{
            try run("DELETE FROM search_index WHERE attachment=?",[file])
            for (i,t) in pages.enumerated() where !t.isEmpty{
                try run("INSERT INTO search_index VALUES(?,?,?,?)",[id,file,String(i+1),t])
            }
        }
    }
    func search(_ q:String)throws->[[String]]{
        let phrase="\""+q.replacingOccurrences(of:"\"",with:"\"\"")+"\""
        // Token search plus substring matching for Chinese and partial identifiers.
        return try run("""
            SELECT entry,attachment,page,substr(content,max(1,instr(lower(content),lower(?))-42),135) FROM search_index WHERE rowid IN (
              SELECT rowid FROM search_index WHERE search_index MATCH ?
              UNION SELECT rowid FROM search_index WHERE instr(lower(content),lower(?))>0
            ) ORDER BY rowid LIMIT 3000
            """,[q,phrase,q])
    }
    func versions(_ id:String)throws->[Object]{
        try run("SELECT body FROM revisions WHERE entry=? ORDER BY n DESC LIMIT 20",[id]).map{try decode($0[0])}
    }
}
