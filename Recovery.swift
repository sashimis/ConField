import Foundation
import AppKit

private let invalidCopy = Issue("The backup is incomplete, changed or incompatible. No workspace was replaced.")
private let missingCopy = Issue("A required attachment is missing or changed. Keep the originals and check your backup.")
private let dbFile="ConField.sqlite"
private let stampFile="ConField-backup.json"
typealias Row=[String:Any]

private func safeFile(_ url:URL)throws{
    guard url.standardizedFileURL.path==url.resolvingSymlinksInPath().path,
          try url.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile==true else{throw invalidCopy}
}
private func readRow(_ file:URL)throws->Row{
    try safeFile(file)
    guard let size=try file.resourceValues(forKeys:[.fileSizeKey]).fileSize,size<48_000_000,
          let value=try JSONSerialization.jsonObject(with:Data(contentsOf:file)) as? Row else{throw invalidCopy}
    return value
}
private func liveFiles(_ raw:String)throws->[String:String]{
    guard let obj=try JSONSerialization.jsonObject(with:Data(raw.utf8)) as? Row,
          let projects=obj["projects"] as? [Row],let entries=obj["entries"] as? [Row],
          obj["courses"] is [Row],obj["schema"] as? String=="confield16" else{throw invalidCopy}
    var files=[String:String]()
    for (rows,field) in [(entries,"files"),(projects,"items")]{
        for row in rows{
            guard let owner=row["id"] as? String,UUID(uuidString:owner) != nil,
                  let list=row[field] as? [Row] else{throw invalidCopy}
            for item in list {
                guard let key=item["id"] as? String else{throw invalidCopy}
                if field=="items",UUID(uuidString:key) != nil,item["digest"]==nil,item["text"] is String{continue}
                if (item["storage_mode"] as? String)=="external_zotero"{continue}
                guard let digest=item["digest"] as? String,!digest.isEmpty else{throw missingCopy}
                files["Sources/"+owner+"/"+key]=digest
            }
        }
    }
    return files
}
private func externalFiles(_ raw:String)->[[String:String]]{
    guard let obj=try? JSONSerialization.jsonObject(with:Data(raw.utf8)) as? Row,
          let entries=obj["entries"] as? [Row] else{return []}
    var out=[[String:String]]()
    for row in entries{
        guard let owner=row["id"] as? String,let list=row["files"] as? [Row] else{continue}
        for item in list where (item["storage_mode"] as? String)=="external_zotero"{
            out.append(["entry":owner,"id":item["id"] as? String ?? "","name":item["name"] as? String ?? "","zotero_key":item["zotero_key"] as? String ?? ""])
        }
    }
    return out
}
private func sourceURL(_ root:URL,_ path:String)throws->URL{
    let parts=path.components(separatedBy:"/")
    guard parts.count==3,parts[0]=="Sources",UUID(uuidString:parts[1]) != nil else{throw invalidCopy}
    return try asset(parts[2],root.appendingPathComponent("Sources/"+parts[1]))
}
private func copyChecked(_ from:URL,_ to:URL,_ digest:String)throws{
    try safeFile(from)
    guard try transfer(from)==digest else{throw missingCopy}
    _=try folder(to.deletingLastPathComponent())
    try fm.copyItem(at:from,to:to)
    try fm.setAttributes([.posixPermissions:0o600],ofItemAtPath:to.path)
    try safeFile(to)
    guard try transfer(to)==digest else{throw missingCopy}
}
private func dbContent(_ dir:URL)throws->String{
    try safeFile(dir.appendingPathComponent(dbFile))
    let db=try LibraryStore(dir)
    try db.validate()
    let raw=try db.load()
    guard !raw.isEmpty else{throw invalidCopy}
    return raw
}

struct RecoveryVault {
    let root:URL
    private var trash:URL{root.appendingPathComponent("Backups")}
    private func slots()throws->[URL]{
        guard trash.resolvingSymlinksInPath().path==trash.path else{throw invalidCopy}
        if !fm.fileExists(atPath:trash.path){return []}
        return try fm.contentsOfDirectory(at:trash,includingPropertiesForKeys:nil).filter{
            UUID(uuidString:String($0.lastPathComponent.suffix(36))) != nil && $0.path==$0.resolvingSymlinksInPath().path
        }.sorted{$0.lastPathComponent>$1.lastPathComponent}
    }
    func list()throws->[[String:String]]{
        try slots().compactMap{url in
            guard var r=(try? readRow(url.appendingPathComponent("action.json"))) as? [String:String] else{return nil}
            r["key"]=url.lastPathComponent
            return r
        }
    }
    func record(_ key:String)throws->String{
        guard let dir=try slots().first(where:{$0.lastPathComponent==key}) else{throw invalidCopy}
        return try dbContent(dir)
    }
    // Only add absent files. Reuse the most recent verified removal copy of each dependency.
    func restoreItems(_ raw:String,store:LibraryStore)throws{
        let current=try liveFiles(store.load()),wanted=try liveFiles(raw)
        let all=try slots()
        let job=PreparedTransfer(stage:try folder(root.appendingPathComponent("Recover-"+UUID().uuidString)))
        for (path,digest) in wanted where current[path] != digest{
            let dst=try sourceURL(root,path)
            if fm.fileExists(atPath:dst.path){
                try safeFile(dst)
                guard try transfer(dst)==digest else{throw missingCopy}
                continue
            }
            var found=false
            for dir in all where dir.lastPathComponent.contains("-remove-"){
                let src=try sourceURL(dir,path)
                if !fm.fileExists(atPath:src.path){continue}
                let temp=job.stage.appendingPathComponent(UUID().uuidString)
                try copyChecked(src,temp,digest)
                job.pending.append((temp,dst));found=true;break
            }
            guard found else{throw missingCopy}
        }
        _=try store.checkpoint("restore")
        try job.commit{try store.save(raw)}
    }
    static func exportFiles(stage:URL,root:URL,output:URL)throws->Row{
        let raw=try dbContent(stage)
        var hashes=try liveFiles(raw)
        for (key,digest) in hashes{
            try copyChecked(sourceURL(root,key),sourceURL(stage,key),digest)
        }
        hashes[dbFile]=try transfer(stage.appendingPathComponent(dbFile))
        var manifest:Row=["format":"ConField-1","files":hashes,"time":Date().timeIntervalSince1970]
        let extRefs=externalFiles(raw)
        if !extRefs.isEmpty{manifest["externalRefs"]=extRefs}
        let stamp=stage.appendingPathComponent(stampFile)
        try JSONSerialization.data(withJSONObject:manifest,options:.sortedKeys).write(to:stamp,options:.atomic)
        guard (try readRow(stamp))["files"] as? [String:String]==hashes else{throw invalidCopy}
        try fm.moveItem(at:stage,to:output)
        return ["name":output.lastPathComponent,"files":hashes.count-1,"path":output.path]
    }
    // The selected backup is never opened as a writable database. Verify a clean local copy.
    static func prepare(_ src:URL,stage:URL,prior:Bool)throws->String{
        let dst=stage.appendingPathComponent(dbFile)
        var raw:String
        if prior{
            let file=src.appendingPathComponent("previous.json")
            _=try readRow(file)
            raw=try String(contentsOf:file,encoding:.utf8)
            let db=try LibraryStore(stage)
            try db.save(raw)
            try db.validate()
        }else{
            let manifest=try readRow(src.appendingPathComponent(stampFile))
            guard manifest["format"] as? String=="ConField-1",
                  let list=manifest["files"] as? [String:String],let digest=list[dbFile] else{throw invalidCopy}
            try copyChecked(src.appendingPathComponent(dbFile),dst,digest)
            raw=try dbContent(stage)
            var required=try liveFiles(raw)
            required[dbFile]=digest
            guard required==list else{throw invalidCopy}
        }
        for (key,digest) in try liveFiles(raw){
            try copyChecked(sourceURL(src,key),sourceURL(stage,key),digest)
        }
        return raw
    }
}

extension ConField {
    var selection:URL{baseFolder.appendingPathComponent("active-safe.txt")}
    var defaultName:String{phase.isEmpty ? "Workspace-Safe":"TestUser"}
    func selectRoot(_ name:String)throws->URL{
        let url=baseFolder.appendingPathComponent(name)
        guard (name==defaultName || (name.hasPrefix("Recovered-") && UUID(uuidString:String(name.dropFirst(10))) != nil)),
              url.path==url.resolvingSymlinksInPath().path else{throw invalidCopy}
        return url
    }
    func initialRoot()throws->URL{
        if !fm.fileExists(atPath:selection.path){return try folder(selectRoot(defaultName))}
        try safeFile(selection)
        let dir=try selectRoot(String(contentsOf:selection,encoding:.utf8))
        guard fm.fileExists(atPath:dir.appendingPathComponent(dbFile).path) else{throw invalidCopy}
        return dir
    }
    func discardPreview(){
        if let dir=previewDir{try? fm.removeItem(at:dir)}
        previewDir=nil
    }
    func recoveryOperation(_ op:String,_ data:Row,_ reply:@escaping(Any?,String?)->Void)throws{
        guard !transferActive,batch==nil else{throw invalidCopy}
        let vault=RecoveryVault(root:root)
        if op=="recycleList"{reply(try vault.list(),nil);return}
        if op=="recycleRead"{reply(try vault.record(data["key"] as? String ?? ""),nil);return}
        if op=="recycleCommit" {
            guard let raw=data["raw"] as? String,raw.utf8.count<48_000_000 else{throw invalidCopy}
            try vault.restoreItems(raw,store:store);reply(true,nil);return
        }
        if op=="discardPreview"{discardPreview();reply(true,nil);return}
        if op=="activateCopy" || op=="switchCopy" {
            let dir:URL
            if op=="activateCopy"{
                guard let staged=previewDir else{throw invalidCopy}
                dir=try selectRoot("Recovered-"+UUID().uuidString)
                try fm.moveItem(at:staged,to:dir);previewDir=nil
            }else{
                dir=try selectRoot(data["name"] as? String ?? "")
                guard fm.fileExists(atPath:dir.appendingPathComponent(dbFile).path) else{throw invalidCopy}
            }
            try Data(dir.lastPathComponent.utf8).write(to:selection,options:.atomic)
            workspaceBlocked=true
            reply(dir.lastPathComponent,nil);return
        }
        if op=="workspaces"{
            let names=try fm.contentsOfDirectory(atPath:baseFolder.path).filter{n in
                guard let d=try? selectRoot(n) else{return false}
                return fm.fileExists(atPath:d.appendingPathComponent(dbFile).path)
            }.sorted()
            var dates=[String:Double]()
            for name in names{
                if let date=try selectRoot(name).resourceValues(forKeys:[.creationDateKey]).creationDate{
                    dates[name]=date.timeIntervalSince1970*1000
                }
            }
            reply(["current":root.lastPathComponent,"names":names,"dates":dates],nil);return
        }
        let exporting=op=="backupCopy",prior=op=="previewPrevious"
        func begin(_ url:URL)throws{
            let selected=url.resolvingSymlinksInPath()
            if exporting && (selected.path==self.baseFolder.path || selected.path.hasPrefix(self.baseFolder.path+"/")) && self.phase.isEmpty{throw invalidCopy}
            self.discardPreview()
            let stage=try folder((exporting ? selected:self.baseFolder).appendingPathComponent(".ConField-stage-"+UUID().uuidString))
            let fmt=DateFormatter();fmt.dateFormat="yyyyMMdd-HHmmss"
            let dest=selected.appendingPathComponent("ConField-"+fmt.string(from:Date())+"-"+String(UUID().uuidString.prefix(6)))
            do{
                if exporting{
                    try self.store.validate()
                    try self.store.backupDatabase(to:stage.appendingPathComponent(dbFile).path)
                }
            }catch{try? fm.removeItem(at:stage);throw error}
            self.transferActive=true
            let origin=self.root!
            self.io.async{
                do{
                    let result:Row
                    if exporting{result=try RecoveryVault.exportFiles(stage:stage,root:origin,output:dest)}
                    else{result=["raw":try RecoveryVault.prepare(selected,stage:stage,prior:prior),"name":selected.lastPathComponent]}
                    DispatchQueue.main.async{
                        if !exporting{self.previewDir=stage}
                        self.transferActive=false;reply(result,nil)
                    }
                }catch{
                    try? fm.removeItem(at:stage)
                    DispatchQueue.main.async{
                        self.transferActive=false;reply(nil,self.tr((error as? Issue)?.message ?? invalidCopy.message))
                    }
                }
            }
        }
        if prior{try begin(root);return}
        #if VERIFY
        if !phase.isEmpty{
            let dir=try folder(qa.appendingPathComponent("External"))
            if exporting{try begin(dir);return}
            guard let src=try fm.contentsOfDirectory(at:dir,includingPropertiesForKeys:nil).first(where:{$0.lastPathComponent.hasPrefix("ConField-")}) else{throw invalidCopy}
            try begin(src);return
        }
        #endif
        let panel=NSOpenPanel()
        panel.canChooseDirectories=true;panel.canChooseFiles=false;panel.canCreateDirectories=exporting
        panel.prompt=tr(exporting ? "Back up here":"Check backup")
        panel.beginSheetModal(for:win){status in
            guard status == .OK,let selected=panel.url else{reply(false,nil);return}
            do{try begin(selected)}catch{reply(nil,self.tr(invalidCopy.message))}
        }
    }
}
