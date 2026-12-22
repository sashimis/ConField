import Foundation
import CryptoKit

// Legacy import uses only known sibling directories. The web view never chooses a filesystem path.
struct LegacyWorkspace {
    let name:String
    let source:URL
    let root:URL
    let conflict=Issue("The source changed, a copy is missing, or a file conflicts. Check the original and preview again.")

    init(name:String,parent:URL,root:URL)throws{
        guard ["Workspace","Beta-15","Preview-16","Preview-15","Independent-14"].contains(name) else{throw Issue("Incompatible workspace format")}
        self.name=name
        self.root=root
        source=parent.appendingPathComponent(name)
        guard fm.fileExists(atPath:source.path),source.standardizedFileURL.path==source.resolvingSymlinksInPath().path else{throw conflict}
    }
    private func locked<T>(_ work:()throws->T)throws->T{
        let lock=source.appendingPathComponent("active.lock")
        let fd=open(lock.path,O_RDONLY|O_NOFOLLOW)
        defer{if fd>=0{close(fd)}}
        if fd<0 ? errno != ENOENT : flock(fd,LOCK_SH|LOCK_NB) != 0{
            throw Issue("Close the previous app and retry the import.")
        }
        return try work()
    }
    private func regular(_ url:URL)throws{
        guard url.standardizedFileURL.path==url.resolvingSymlinksInPath().path,
              let attr=try? url.resourceValues(forKeys:[.isRegularFileKey,.fileSizeKey]),
              attr.isRegularFile==true,(attr.fileSize ?? 0)>0 else{throw conflict}
    }
    private func staging()throws->URL{
        let dir=root.appendingPathComponent("Import-"+UUID().uuidString)
        return try folder(dir)
    }
    private func snapshot()throws->String{
        if name=="Independent-14"{
            let url=source.appendingPathComponent("workspace.json")
            try regular(url)
            guard let size=try url.resourceValues(forKeys:[.fileSizeKey]).fileSize,size<48_000_000 else{throw conflict}
            return try String(contentsOf:url,encoding:.utf8)
        }
        let stage=try staging()
        defer{try? fm.removeItem(at:stage)}
        guard !fm.fileExists(atPath:source.appendingPathComponent("ConField.sqlite-journal").path) else{throw conflict}
        for suffix in ["","-wal"]{
            let file="ConField.sqlite"+suffix
            let url=source.appendingPathComponent(file)
            if suffix != "",((try? url.resourceValues(forKeys:[.fileSizeKey]).fileSize) ?? 0)==0{continue}
            try regular(url)
            let copy=stage.appendingPathComponent(file)
            try fm.copyItem(at:url,to:copy)
            try fm.setAttributes([.posixPermissions:0o600],ofItemAtPath:copy.path)
        }
        let store=try LibraryStore(stage)
        try store.validate()
        return try store.load()
    }
    private func token(_ raw:String)->String{
        Data(SHA256.hash(data:Data(raw.utf8))).base64EncodedString()
    }
    func preview()throws->[String:String]{
        try locked{
            let raw=try snapshot()
            guard !raw.isEmpty else{throw Issue("The selected workspace is empty. Choose another one.")}
            return ["raw":raw,"token":token(raw),"kind":name=="Independent-14" ? "v14":"sqlite"]
        }
    }
    func stageFiles(preview:String,files:[[String:String]])throws->PreparedTransfer{
        try locked{
            let raw=try snapshot()
            guard token(raw)==preview else{throw conflict}
            let job=PreparedTransfer(stage:try staging())
            for f in files{
                guard let from=f["source"],UUID(uuidString:from) != nil,
                      let owner=f["owner"],UUID(uuidString:owner) != nil,
                      let key=f["id"],let expected=f["digest"],!expected.isEmpty else{throw conflict}
                let src=try located(from,key,in:source)
                let dst=try located(owner,key,in:root)
                try regular(src)
                if fm.fileExists(atPath:dst.path){
                    try regular(dst)
                    guard try transfer(src)==expected,try transfer(dst)==expected else{throw conflict}
                    continue
                }
                let temp=job.stage.appendingPathComponent(UUID().uuidString)
                try fm.copyItem(at:src,to:temp)
                try fm.setAttributes([.posixPermissions:0o600],ofItemAtPath:temp.path)
                try regular(temp)
                guard try transfer(temp)==expected else{throw conflict}
                job.pending.append((temp,dst))
            }
            return job
        }
    }
    private func located(_ owner:String,_ file:String,in parent:URL)throws->URL{
        let old=parent.appendingPathComponent("\u{6750}\u{6599}/"+owner)
        let dir=fm.fileExists(atPath:old.path) ? old:parent.appendingPathComponent("Sources/"+owner)
        guard dir.standardizedFileURL.path==dir.resolvingSymlinksInPath().path else{throw conflict}
        return try asset(file,dir)
    }
}

final class PreparedTransfer {
    let stage:URL
    var pending=[(URL,URL)]()
    init(stage:URL){self.stage=stage}
    deinit{try? fm.removeItem(at:stage)}

    // Never replace a destination file. On a failed transaction, undo only this job's moves.
    func commit(_ save:()throws->Void)throws{
        var placed=[URL](),created=[URL]()
        do{
            for (src,dst) in pending{
                let dir=dst.deletingLastPathComponent()
                guard dst.standardizedFileURL.path==dst.resolvingSymlinksInPath().path else{throw Issue("Source link changed. Import the file again.")}
                if !fm.fileExists(atPath:dir.path){_ = try folder(dir);created.append(dir)}
                try fm.moveItem(at:src,to:dst)
                placed.append(dst)
            }
            try save()
        }catch{
            for f in placed{try? fm.removeItem(at:f)}
            for dir in created where (try? fm.contentsOfDirectory(atPath:dir.path).isEmpty)==true{try? fm.removeItem(at:dir)}
            throw error
        }
    }
}
