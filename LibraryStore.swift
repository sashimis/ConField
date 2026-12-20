import Foundation
import SQLite3

// This store is solely for the personal research domain. No caller supplies SQL or a path.
final class LibraryStore {
    private var db: OpaquePointer?
    private let transient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
    private let problem = Issue("Cannot open or save the personal library. Back up the workspace and check disk space.")
    init(_ root:URL) throws {
        let path=root.appendingPathComponent("ConField.sqlite").path
        guard sqlite3_open_v2(path,&db,SQLITE_OPEN_READWRITE|SQLITE_OPEN_CREATE|SQLITE_OPEN_FULLMUTEX,nil)==SQLITE_OK else{throw problem}
        try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:path)
        try run("PRAGMA foreign_keys=ON")
        try run("PRAGMA synchronous=FULL")
        let version=try run("PRAGMA user_version").first?.first
        guard ["0","1","2"].contains(version ?? "") else{throw problem}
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
                    "PRAGMA user_version=1"
                ] {try run(sql)}
            }
        }
        if version != "2"{
            try transaction{
                try run("CREATE TABLE profile_fields(field_id TEXT PRIMARY KEY, value TEXT NOT NULL, provenance TEXT NOT NULL, confirmed_at INTEGER NOT NULL)")
                try run("PRAGMA user_version=2")
            }
        }
    }
    deinit{sqlite3_close(db)}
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
                rows.append((0..<sqlite3_column_count(stmt)).map{String(cString:sqlite3_column_text(stmt,$0))})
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
    func load()throws->String{
        guard let line=try run("SELECT body FROM preferences WHERE id=1").first else{return ""}
        var obj=try decode(line[0])
        var profile=Object()
        for r in try run("SELECT field_id,value,provenance,confirmed_at FROM profile_fields"){
            profile[r[0]]=["value":r[1],"source":r[2],"confirmed":Int64(r[3]) ?? 0] as Object
        }
        obj["profile"]=profile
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
    func save(_ raw:String)throws{
        var obj=try decode(raw)
        guard obj["schema"] as? String=="confield15",let projects=obj.removeValue(forKey:"projects") as? [Object],let entries=obj.removeValue(forKey:"entries") as? [Object] else{throw problem}
        try transaction {
            if let profile=obj.removeValue(forKey:"profile") as? [String:Object] {
                // Only manually confirmed teacher attributes. Never feed these into search_index.
                let allowed=["teacher.name","teacher.institution","teacher.department","teacher.position","teacher.interests"]
                for field in allowed{
                    guard let f=profile[field],let value=f["value"] as? String,let date=f["confirmed"] as? NSNumber else{continue}
                    try run("INSERT OR REPLACE INTO profile_fields VALUES(?,?,?,?)",[field,value,"manual",date.stringValue])
                }
            }
            try run("INSERT OR REPLACE INTO preferences VALUES(1,?)",[try encode(obj)])
            for e in entries{
                let id=try validID(e),json=try encode(e)
                guard let kind=e["kind"] as? String,["reference","note","teaching","policy"].contains(kind),let title=e["title"] as? String else{throw problem}
                if let old=try run("SELECT body FROM entries WHERE id=?",[id]).first,old[0]==json{continue}
                try run("INSERT INTO entries VALUES(?,?,?,?,1) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,title=excluded.title,body=excluded.body,revision=revision+1",[id,kind,title,json])
                try run("INSERT INTO revisions SELECT id,revision,body FROM entries WHERE id=?",[id])
                let files=e["files"] as? [Object] ?? []
                for f in files{
                    guard let key=f["id"] as? String,let sha=f["digest"] as? String else{throw problem}
                    try run("INSERT OR IGNORE INTO attachments VALUES(?,?,?,?)",[key,id,sha,try encode(f)])
                }
                try run("DELETE FROM search_index WHERE entry=? AND attachment='' ",[id])
                let fields=["title","tags","folder","body","search","date","issuer"].compactMap{e[$0] as? String}
                try run("INSERT INTO search_index VALUES(?,'',0,?)",[id,fields.joined(separator:"\n")])
            }
            for (index,var p) in projects.enumerated(){
                let id=try validID(p)
                guard let drafts=p.removeValue(forKey:"docs") as? [Object] else{throw problem}
                let pins=p.removeValue(forKey:"pins") as? [String] ?? []
                try run("INSERT INTO projects VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,ord=excluded.ord",[id,try encode(p),String(index)])
                try run("DELETE FROM links WHERE project=?",[id])
                for pin in pins{try run("INSERT INTO links VALUES(?,?)",[id,pin])}
                for (i,d) in drafts.enumerated(){
                    try run("INSERT INTO drafts VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,ord=excluded.ord WHERE body!=excluded.body OR ord!=excluded.ord",[try validID(d),id,try encode(d),String(i)])
                }
            }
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
