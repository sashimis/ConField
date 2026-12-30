import AppKit
import WebKit
import PDFKit
import AVKit
import UniformTypeIdentifiers
import CryptoKit
import SQLite3

struct Issue: LocalizedError {
    let message:String
    init(_ s:String){message=s}
    var errorDescription:String?{message}
}
let kinds = ["pdf":"pdf","docx":"word","txt":"note","md":"note","csv":"table","tsv":"table","xlsx":"table","xls":"table","mp3":"audio","wav":"audio","m4a":"audio","aiff":"audio","aac":"audio","mp4":"video","mov":"video","m4v":"video","jpg":"image","jpeg":"image","png":"image","heic":"image"]
let fm=FileManager.default
func folder(_ u:URL)throws->URL{
    try fm.createDirectory(at:u,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
    return u
}
func asset(_ name:String,_ base:URL)throws->URL{
    guard name.range(of:#"^[A-F0-9-]{36}\.[a-z0-9]+$"#,options:.regularExpression) != nil, kinds[(name as NSString).pathExtension] != nil else{throw Issue("Invalid source ID. Import the file again.")}
    let url=base.appendingPathComponent(name)
    guard url.path==url.resolvingSymlinksInPath().path else{throw Issue("Source link changed. Import the file again.")}
    return url
}
func transfer(_ url:URL,into output:FileHandle?=nil)throws->String{
    let input=try FileHandle(forReadingFrom:url)
    defer{try? input.close()}
    var hash=SHA256()
    while let chunk=try input.read(upToCount:1048576),!chunk.isEmpty {
        hash.update(data:chunk)
        try output?.write(contentsOf:chunk)
    }
    return Data(hash.finalize()).base64EncodedString()
}
func ingest(_ urls:[URL],_ base:URL,_ copyError:String)->[[String:Any]]{
    return urls.map{ u in
        do{
            let ext=u.pathExtension.lowercased()
            guard let kind=kinds[ext],try u.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile==true else{throw Issue("Choose a supported local file.")}
            let size=try u.resourceValues(forKeys:[.fileSizeKey]).fileSize ?? 0
            guard size>0 else{throw Issue("The file is empty. Check the original.")}
            let id=UUID().uuidString+"."+ext
            let target=try asset(id,base)
            let output=try FileHandle(forWritingTo:try create(target))
            let digest:String
            do{
                digest=try transfer(u,into:output)
                try output.synchronize();try output.close()
                guard try target.resourceValues(forKeys:[.fileSizeKey]).fileSize==size else{throw Issue("The file changed during import. Try again.")}
            }catch{try? output.close();try? fm.removeItem(at:target);throw error}
            return ["name":u.lastPathComponent,"id":id,"kind":kind,"size":size,"digest":digest]
        }catch{return ["error":u.lastPathComponent+copyError]}
    }
}
func create(_ url:URL)throws->URL{
    try Data().write(to:url,options:.withoutOverwriting)
    try fm.setAttributes([.posixPermissions:0o600],ofItemAtPath:url.path)
    return url
}
func teachingText(_ u:URL)throws->[String:Any]{
    let ext=u.pathExtension.lowercased()
    guard ["docx","txt","md"].contains(ext),
          let attr=try? u.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey]),
          attr.isRegularFile==true,attr.isSymbolicLink != true,
          let size=attr.fileSize,size>0,size<=24*1024*1024,
          let bytes=try? Data(contentsOf:u),bytes.count==size else{
        throw Issue("Choose a nonempty DOCX, TXT or Markdown file up to 24 MiB.")
    }
    return ["name":u.deletingPathExtension().lastPathComponent,"ext":ext,"data":bytes.base64EncodedString()]
}
func preview(_ url:URL,_ p:Int)throws->[String:Any]{
    let ext=url.pathExtension
    guard let kind=kinds[ext],let size=try url.resourceValues(forKeys:[.fileSizeKey]).fileSize else{throw Issue("Copy not found. Import the original again.")}
    if kind=="pdf" || kind=="image" {
        let image:NSImage
        var total=1,layer=""
        if kind=="pdf"{
            guard let pdf=PDFDocument(url:url),!pdf.isLocked,let page=pdf.page(at:p-1) else{throw Issue("Check the PDF page count and password settings.")}
            total=pdf.pageCount
            layer=String((page.string ?? "").prefix(150000))
            image=page.thumbnail(of:NSSize(width:1550,height:2100),for:.cropBox)
        }else{
            guard let source=CGImageSourceCreateWithURL(url as CFURL,nil),
            let cg=CGImageSourceCreateThumbnailAtIndex(source,0,[kCGImageSourceCreateThumbnailWithTransform:true,kCGImageSourceThumbnailMaxPixelSize:1800,kCGImageSourceCreateThumbnailFromImageAlways:true] as CFDictionary) else{throw Issue("Cannot preview this image. Try PNG or JPEG.")}
            image=NSImage(cgImage:cg,size:.zero)
        }
        guard let data=image.tiffRepresentation,let jpg=NSBitmapImageRep(data:data)?.representation(using:.jpeg,properties:[.compressionFactor:0.9]) else{throw Issue("Cannot render this page. Open the copy in Finder.")}
        return ["data":jpg.base64EncodedString(),"total":total,"text":layer]
    }
    guard size<=24*1024*1024 else{throw Issue("The file exceeds the 24 MiB preview limit. Open it in Finder or split it before importing.")}
    return ["data":try Data(contentsOf:url).base64EncodedString()]
}

@main @MainActor
final class ConField:NSObject, NSApplicationDelegate,NSWindowDelegate,WKScriptMessageHandlerWithReply,WKNavigationDelegate {
    var win:NSWindow!
    var web:FileDropView!
    var batch:ImportBatch?
    var transferActive=false
    #if VERIFY
    var rejectBatchForTest=false
    #endif
    func applicationWillTerminate(_ notification:Notification){batch?.discard();discardPreview()}
    var movie:NSPanel?
    let player=AVPlayerView()
    var root:URL!
    var baseFolder:URL!
    var previewDir:URL?
    var workspaceBlocked=false
    var blockReason=""
    var lockFD:Int32 = -1
    var closing=false
    var language="en"
    var languageFile:URL {root.appendingPathComponent("language.txt")}
    let chinese:[String:String]={
        guard let u=Bundle.main.url(forResource:"zh-Hans",withExtension:"json"),
              let bytes=try? Data(contentsOf:u) else{return [:]}
        return (try? JSONDecoder().decode([String:String].self,from:bytes)) ?? [:]
    }()
    func tr(_ text:String)->String{language=="zh-Hans" ? (chinese[text] ?? text) : text}
    var ready=false
    var dirty=false
    var phase=""
    let qa=Bundle.main.bundleURL.deletingLastPathComponent().appendingPathComponent("qa")
    let io=DispatchQueue(label:"local.confield.materials")
    var previewFile:URL {Bundle.main.url(forResource:"desk",withExtension:"html")!}
    var store:LibraryStore!
    var lastBackup=Date.distantPast
    static func main(){
        if CommandLine.arguments.contains("--self-test"){
            do{
                let report=try runV17SelfTest()
                let data=try JSONSerialization.data(withJSONObject:report,options:[.sortedKeys])
                print(String(decoding:data,as:UTF8.self))
                exit(0)
            }catch{
                fputs("SELF_TEST_FAILED: \(error)\n",stderr)
                exit(1)
            }
        }
        let app=NSApplication.shared,delegate=ConField()
        app.delegate=delegate
        app.setActivationPolicy(.regular)
        withExtendedLifetime(delegate){app.run()}
    }
    func applicationDidFinishLaunching(_ n:Notification){
#if VERIFY
        let args=CommandLine.arguments
        if args.count==3 && args[1]=="--confield-test" {
            guard ["first","reopen","resumeCourse"].contains(args[2]) else{exit(6)}
            phase=args[2]
        }
#endif
        do{
            if phase.isEmpty{
                baseFolder=try folder(fm.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:true).appendingPathComponent("ConField"))
            }else{
                baseFolder=try folder(qa)
                DispatchQueue.main.asyncAfter(deadline:.now()+120){exit(7)}
            }
            baseFolder=baseFolder.resolvingSymlinksInPath()
            do{root=try initialRoot()}catch{
                root=baseFolder
                workspaceBlocked=true
            }
            if let preferred=try? String(contentsOf:languageFile,encoding:.utf8){language=preferred}
            else if phase.isEmpty && Locale.preferredLanguages.first?.hasPrefix("zh")==true {language="zh-Hans"}
            lockFD=open(baseFolder.appendingPathComponent("daily-safe.lock").path,O_RDWR|O_CREAT,0o600)
            guard lockFD>=0,flock(lockFD,LOCK_EX|LOCK_NB)==0 else{throw Issue(tr("Workspace unavailable. Close other ConField windows and check folder permissions."))}
            do{
                guard !workspaceBlocked else{throw Issue("The backup is incomplete, changed or incompatible. No workspace was replaced.")}
                store=try LibraryStore(root)
                try store.validate()
                _=try store.load()
            }catch{
                workspaceBlocked=true
                blockReason=(error as? Issue)?.message ?? "Cannot open or save the personal library. Back up the workspace and check disk space."
            }
        }catch{if !phase.isEmpty{print(error);exit(2)};NSAlert(error:error).runModal();exit(1)}
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addScriptMessageHandler(self,contentWorld:.page,name:"desk")
        web=FileDropView(frame:.zero,configuration:config)
        web.receive={ [weak self] urls in self?.receiveFiles(urls) ?? false }
        web.navigationDelegate=self
        let size=NSScreen.main?.visibleFrame.size ?? NSSize(width:1366,height:820)
        win=NSWindow(contentRect:NSRect(x:0,y:0,width:min(size.width-40,1400),height:min(size.height-90,880)),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        win.isReleasedWhenClosed=false;win.minSize=NSSize(width:720,height:510)
        win.contentView=web;win.delegate=self;win.center()
        web.registerFiles()
        updateLanguage()
        if phase.isEmpty{win.makeKeyAndOrderFront(nil);NSApp.activate(ignoringOtherApps:true)}
        web.loadFileURL(previewFile,allowingReadAccessTo:previewFile)
    }
    func updateLanguage(){
        win.title="ConField  ·  "+tr("Research Workspace")+"    V1.7.0 · \(tr("Data interop"))"
        let bar=NSMenu()
        func menu(_ name:String,_ entries:[(String,String,String)]){
            let item=bar.addItem(withTitle:tr(name),action:nil,keyEquivalent:"")
            let m=NSMenu(title:tr(name));item.submenu=m
            for (label,selector,key) in entries{
                let a=m.addItem(withTitle:tr(label),action:Selector(selector),keyEquivalent:key)
                if selector=="action:" {a.target=self}
            }
        }
        menu("ConField",[("About ConField","orderFrontStandardAboutPanel:",""),("Hide ConField","hide:","h"),("Quit ConField","terminate:","q")])
        menu("File",[("New Project","action:","N"),("New Draft","action:","n"),("Import Sources","action:","i"),("Save","action:","s"),("Export","action:","e"),("Close","performClose:","w")])
        menu("Edit",[("Undo","undo:","z"),("Redo","redo:","Z"),("Cut","cut:","x"),("Copy","copy:","c"),("Paste","paste:","v"),("Select All","selectAll:","a")])
        menu("View",[("Zoom In","action:","="),("Zoom Out","action:","-"),("Actual Size","action:","0")])
        NSApp.mainMenu=bar
    }
    @objc func action(_ s:NSMenuItem){
        let k=s.keyEquivalent
        if ["=","-","0"].contains(k){web.pageZoom=k=="0" ? 1:min(2,max(0.8,web.pageZoom+(k=="=" ? 0.1 : -0.1)));return}
        if let name=["N":"newProject","n":"newDoc","i":"import","s":"version","e":"export"][k],ready {
            web.evaluateJavaScript("menuAction('\(name)')")
        }
    }
    func windowShouldClose(_ sender:NSWindow)->Bool{
        if sender===win{NSApp.terminate(nil);return false}
        return true
    }
    func windowWillClose(_ n:Notification){if (n.object as? NSWindow)===movie{player.player?.pause()}}
    func applicationShouldTerminate(_ sender:NSApplication)->NSApplication.TerminateReply{
        if transferActive{return .terminateCancel}
        if workspaceBlocked || (!ready && !dirty){return .terminateNow}
        if closing{return .terminateLater}
        closing=true
        web.callAsyncJavaScript("return await leave()",arguments:[:],in:nil,in:.page){r in
            self.closing=false
            if case .success(let value)=r,value as? Bool==true{sender.reply(toApplicationShouldTerminate:true);return}
            let a=NSAlert();a.messageText=self.tr("Could not confirm the save");a.informativeText=self.tr("Return to the draft to retry or export. Quitting now will discard unsaved changes.")
            a.addButton(withTitle:self.tr("Return to Draft"));a.addButton(withTitle:self.tr("Discard and Quit"))
            sender.reply(toApplicationShouldTerminate:a.runModal() == .alertSecondButtonReturn)
        }
        return .terminateLater
    }
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView){
        ready=false
        batch?.discard();batch=nil
        webView.reload()
    }
    func webView(_ view:WKWebView,decidePolicyFor a:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
        decisionHandler(a.request.url==previewFile ? .allow:.cancel)
    }
    func webView(_ view:WKWebView,didFinish n:WKNavigation!){
        #if VERIFY
        if phase.isEmpty{return}
        do{
            let script=try String(contentsOf:Bundle.main.bundleURL.appendingPathComponent("Contents/Resources/native-qa.js"),encoding:.utf8)
            view.callAsyncJavaScript(script,arguments:["phase":phase],in:nil,in:.page){result in
                print(result)
                if case .success(let val)=result,val as? String=="ok"{exit(0)}
                exit(3)
            }
        }catch{print(error);exit(4)}
        #endif
    }
    func launchMedia(_ u:URL,_ seconds:Double){
        movie?.close()
        let video=kinds[u.pathExtension]=="video"
        let panel=NSPanel(contentRect:NSRect(x:0,y:0,width:620,height:video ? 386:110),styleMask:[.titled,.closable,.resizable],backing:.buffered,defer:false)
        movie=panel;panel.delegate=self;panel.isReleasedWhenClosed=false;panel.isFloatingPanel=true
        panel.title="ConField · "+tr(video ? "Video":"Audio")
        let media=AVPlayer(url:u)
        player.player=media;player.controlsStyle=video ? .floating:.inline
        media.seek(to:CMTime(seconds:seconds,preferredTimescale:600),toleranceBefore:.zero,toleranceAfter:.zero)
        let mark=NSButton(title:self.tr("Use Current Time"),target:self,action:#selector(stamp))
        let area=panel.contentView!
        for child in [player as NSView,mark]{
            child.translatesAutoresizingMaskIntoConstraints=false;area.addSubview(child)
        }
        NSLayoutConstraint.activate([player.topAnchor.constraint(equalTo:area.topAnchor),player.leadingAnchor.constraint(equalTo:area.leadingAnchor),player.trailingAnchor.constraint(equalTo:area.trailingAnchor),player.bottomAnchor.constraint(equalTo:mark.topAnchor,constant:-8),mark.bottomAnchor.constraint(equalTo:area.bottomAnchor,constant:-8),mark.centerXAnchor.constraint(equalTo:area.centerXAnchor)])
        panel.minSize=NSSize(width:360,height:130);panel.center();panel.makeKeyAndOrderFront(nil)
    }
    @objc func stamp(){
        guard let p=player.player,p.status == .readyToPlay,p.currentTime().seconds.isFinite else{NSSound.beep();return}
        p.pause()
        web.evaluateJavaScript("mediaStamp(\(p.currentTime().seconds))")
        movie?.close()
    }
    func workspaceSave(_ raw:String)throws{
        guard !transferActive,!workspaceBlocked,ready else{throw Issue("Close the previous app and retry the import.")}
        let data=Data(raw.utf8)
        guard data.count<48_000_000,let obj=try JSONSerialization.jsonObject(with:data) as? [String:Any],obj["schema"] as? String=="confield16",obj["projects"] is [Any] else{throw Issue("Save failed. Export your draft, then shorten long notes and try again.")}
        let backup=root.appendingPathComponent("previous.json")
        if Date().timeIntervalSince(lastBackup)>120{
            let old=Data(try store.load().utf8)
            if (try? JSONSerialization.jsonObject(with:old)) != nil{try old.write(to:backup,options:.atomic)}
            lastBackup=Date()
        }
        try store.save(raw)
        dirty=false
    }
    func sourceDirectory(_ id:String)throws->URL{
        guard UUID(uuidString:id) != nil else{throw Issue("Select a project first.")}
        let legacy=root.appendingPathComponent("\u{6750}\u{6599}/"+id)
        let dir=fm.fileExists(atPath:legacy.path) ? legacy : root.appendingPathComponent("Sources/"+id)
        guard dir.standardizedFileURL.path==dir.resolvingSymlinksInPath().path else{throw Issue("Source link changed. Import the file again.")}
        return try folder(dir)
    }
    private func legacyParentURL()->URL{
        #if VERIFY
        if !phase.isEmpty{return qa.appendingPathComponent("LegacySim")}
        #endif
        return root.deletingLastPathComponent()
    }
    private func listLegacyWorkspaces()->[[String:String]]{
        let parent=legacyParentURL()
        let candidates=["Workspace","Beta-15","Preview-16","Preview-15","Independent-14"]
        var found=[[String:String]]()
        for name in candidates{
            let dir=parent.appendingPathComponent(name)
            if name=="Independent-14"{
                let jsonURL=dir.appendingPathComponent("workspace.json")
                if let sz=(try? jsonURL.resourceValues(forKeys:[.fileSizeKey]).fileSize),sz>2{
                    found.append(["id":name,"kind":"v14"])
                }
            }else{
                let dbURL=dir.appendingPathComponent("ConField.sqlite")
                if let sz=(try? dbURL.resourceValues(forKeys:[.fileSizeKey]).fileSize),sz>0{
                    found.append(["id":name,"kind":"sqlite"])
                }
            }
        }
        return found
    }
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage,replyHandler reply:@escaping(Any?,String?)->Void){
        guard message.frameInfo.isMainFrame,let data=message.body as? [String:Any],let op=data["op"] as? String else{reply(nil,self.tr("Please reopen ConField."));return}
        func ok(_ v:Any){reply(v,nil)}
        do{
            let project=data["project"] as? String ?? ""
            func base()throws->URL{try sourceDirectory(project)}
            func file()throws->URL{
                if let extPath=data["externalPath"] as? String,!extPath.isEmpty{
                    let u=URL(fileURLWithPath:extPath).resolvingSymlinksInPath()
                    guard fm.fileExists(atPath:u.path),
                          try u.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile==true,
                          kinds[u.pathExtension.lowercased()] != nil else{throw Issue("External file not found. Check the Zotero storage folder.")}
                    return u
                }
                return try asset(data["id"] as? String ?? "",base())
            }
            if workspaceBlocked && !["language","root","previewBackup","previewPrevious","discardPreview","activateCopy","workspaces","switchCopy","snapshot","export"].contains(op){
                throw Issue(blockReason.isEmpty ? "Reopen ConField to use the selected workspace." : blockReason)
            }
            switch op{
            case "recycleList","recycleRead","recycleCommit","backupCopy","previewBackup","previewPrevious","discardPreview","activateCopy","workspaces","switchCopy":
                try recoveryOperation(op,data,reply)
            #if VERIFY
            case "probeFiles" where !phase.isEmpty:
                let inputs=qa.appendingPathComponent("Samples")
                let names=data["names"] as? [String] ?? []
                let fixtures=try fm.contentsOfDirectory(at:inputs,includingPropertiesForKeys:nil)+[qa.appendingPathComponent("test.bib"),qa.appendingPathComponent("practice.json"),qa.appendingPathComponent("课程 阅读.pdf"),qa.appendingPathComponent("empty.txt"),qa.appendingPathComponent("broken.json"),qa.appendingPathComponent("test.ris"),qa.appendingPathComponent("unsupported.xyz"),inputs]
                let urls=names.compactMap{name in fixtures.first{$0.lastPathComponent==name}}
                ok(DropProbe().run(urls,web))
            case "probeReject" where !phase.isEmpty:
                rejectBatchForTest=true;ok(true)
            case "probeHover" where !phase.isEmpty:
                web.showDrop(data["visible"] as? Bool == true);ok(true)
            case "probeCount" where !phase.isEmpty:
                ok(batch != nil)
            case "probeMigration" where !phase.isEmpty:
                ok(try runMigrationSelfTest())
            case "menuTest":ok(NSApp.mainMenu?.items[1].submenu?.title ?? "")
            #endif
            case "legacyWorkspaces":ok(listLegacyWorkspaces())
            case "protectedSave":
                guard !transferActive,let raw=data["raw"] as? String,raw.utf8.count<48_000_000,
                      let reason=data["reason"] as? String else{throw Issue("Save failed. Check permissions and disk space.")}
                let backup=try store.checkpoint(reason,files:data["removed"] as? [[String:String]] ?? [],record:data["record"] as? [String:String] ?? [:])
                #if VERIFY
                if rejectBatchForTest {rejectBatchForTest=false;throw Issue("Test-only save failure")}
                #endif
                try store.save(raw,removing:true);dirty=false;ok(backup)
            case "importLegacy","commitLegacy":
                guard !transferActive,batch==nil else{throw Issue("Close the previous app and retry the import.")}
                let workspace=try LegacyWorkspace(name:data["name"] as? String ?? "",parent:legacyParentURL(),root:root)
                let token=data["token"] as? String ?? ""
                let files=data["files"] as? [[String:String]] ?? []
                let raw=data["raw"] as? String ?? ""
                transferActive=true
                io.async{
                    do{
                        if op=="importLegacy"{
                            let payload=try workspace.preview()
                            DispatchQueue.main.async{self.transferActive=false;ok(payload)}
                            return
                        }
                        guard !raw.isEmpty,raw.utf8.count<48_000_000 else{throw Issue("Save failed. Check permissions and disk space.")}
                        let job=try workspace.stageFiles(preview:token,files:files)
                        DispatchQueue.main.async{
                            defer{self.transferActive=false}
                            do{
                                let backup=try self.store.checkpoint("merge")
                                try job.commit{
                                    #if VERIFY
                                    if self.rejectBatchForTest {self.rejectBatchForTest=false;throw Issue("Test-only save failure")}
                                    #endif
                                    try self.store.save(raw)
                                }
                                self.dirty=false
                                ok(["backup":backup,"copied":job.pending.count])
                            }catch{reply(nil,self.tr("Import not committed. Check the workspace and free space, then retry."))}
                        }
                    }catch{
                        DispatchQueue.main.async{
                            self.transferActive=false
                            reply(nil,self.tr((error as? Issue)?.message ?? "Import not committed. Check the workspace and free space, then retry."))
                        }
                    }
                }
            case "projectPDF":
                let source=try file()
                guard source.pathExtension=="pdf",fm.fileExists(atPath:source.path),
                      let title=data["name"] as? String,let digest=data["digest"] as? String else{throw Issue("Select a PDF.")}
                io.async{
                    let valid=(try? transfer(source))==digest
                    DispatchQueue.main.async{
                        if valid {ok(self.receiveFiles([source],localPDFName:title))}
                        else{reply(nil,self.tr("Source link changed. Import the file again."))}
                    }
                }
            case "chooseFiles":chooseFiles();ok(true)
            case "batchRead","batchTeaching","batchCancel","batchCopy","batchCommit":try batchMessage(data,op,reply:reply)
            case "language":
                if let lang=data["locale"] as? String,["en","zh-Hans"].contains(lang){
                    try Data(lang.utf8).write(to:languageFile,options:.atomic)
                    language=lang;updateLanguage()
                }
                ok(language)
            case "load":
                do{ok(try store.load())}catch{workspaceBlocked=true;throw error}
            case "blockWrites":workspaceBlocked=true;ok(true)
            case "ready":ready=true;ok(true)
            case "dirty":dirty=true;ok(true)
            case "save":try workspaceSave(data["raw"] as? String ?? "");ok(true)
            case "patchDraft":
                guard !transferActive,!workspaceBlocked,ready else{throw Issue("Close the previous app and retry the import.")}
                guard let pid=data["projectId"] as? String,let draft=data["draft"] as? [String:Any] else{throw Issue("Save failed. Check permissions and disk space.")}
                let updated=(data["updated"] as? NSNumber)?.int64Value ?? Int64(Date().timeIntervalSince1970*1000)
                try store.patchDraft(projectId:pid,draft:draft,updated:updated);dirty=false;ok(true)
            case "upsertEntries":
                guard !transferActive,!workspaceBlocked,ready else{throw Issue("Close the previous app and retry the import.")}
                guard let list=data["entries"] as? [[String:Any]] else{throw Issue("Save failed. Check permissions and disk space.")}
                ok(["updated":try store.upsertEntries(list)])
            case "upsertExternalBindings":
                guard !transferActive,!workspaceBlocked,ready else{throw Issue("Close the previous app and retry the import.")}
                guard let list=data["bindings"] as? [[String:Any]] else{throw Issue("Save failed. Check permissions and disk space.")}
                try store.upsertExternalBindings(list);ok(true)
            case "upsertCompiledCard":
                guard !transferActive,!workspaceBlocked,ready else{throw Issue("Close the previous app and retry the import.")}
                guard let card=data["card"] as? [String:Any] else{throw Issue("Save failed. Check permissions and disk space.")}
                try store.upsertCompiledCard(card);ok(true)
            case "deleteCompiledCard":
                guard !transferActive,!workspaceBlocked,ready else{throw Issue("Close the previous app and retry the import.")}
                try store.deleteCompiledCard(data["card_id"] as? String ?? "");ok(true)
            case "checkCardDrift":
                ok(try store.checkCompiledCardDrift())
            case "verifyPageOffset":
                guard !transferActive,!workspaceBlocked,ready else{throw Issue("Close the previous app and retry the import.")}
                guard let receipt=data["receipt"] as? [String:Any] else{throw Issue("Save failed. Check permissions and disk space.")}
                try store.upsertPageOffsetReceipt(receipt);ok(true)
            case "zoteroDiscover":
                let ov=data["dataDir"] as? String
                let curRoot=root
                io.async{
                    let res=ZoteroBridge.discover(root:curRoot,overrideDir:ov)
                    DispatchQueue.main.async{ok(res)}
                }
            case "zoteroChooseDir":
                guard phase.isEmpty else{ok(false);return}
                let panel=NSOpenPanel()
                panel.canChooseDirectories=true;panel.canChooseFiles=false
                panel.prompt=tr("Select Zotero data folder")
                panel.beginSheetModal(for:win){status in
                    guard status == .OK,let url=panel.url else{ok(false);return}
                    let path=url.resolvingSymlinksInPath().path
                    guard fm.fileExists(atPath:url.appendingPathComponent("zotero.sqlite").path) else{
                        reply(nil,self.tr("Cannot read the selected Zotero library. Check that zotero.sqlite exists and is readable."));return
                    }
                    try? ZoteroBridge.saveSettings(root:self.root,patch:["zoteroDataDir":path])
                    ok(ZoteroBridge.discover(root:self.root,overrideDir:path))
                }
            case "zoteroPullPreview":
                let dir=(data["dataDir"] as? String) ?? (ZoteroBridge.discover(root:root)["dataDir"] as? String ?? "")
                let baseAtt=data["baseAttachmentPath"] as? String ?? ""
                let col=data["collection"] as? String ?? ""
                let limit=data["limit"] as? Int ?? 500
                io.async{
                    do{
                        let res=try ZoteroBridge.pullPreview(dataDir:dir,baseAttachmentPath:baseAtt,collectionFilter:col,limit:limit)
                        DispatchQueue.main.async{ok(res)}
                    }catch{
                        DispatchQueue.main.async{reply(nil,self.tr((error as? Issue)?.message ?? "Cannot read the selected Zotero library. Check that zotero.sqlite exists and is readable."))}
                    }
                }
            case "zoteroExportOutbox":
                guard let records=data["records"] as? [[String:Any]],!records.isEmpty else{throw Issue("Select at least one reference to export.")}
                ok(try ZoteroBridge.exportOutbox(root:root,entries:records))
            case "obsidianChooseDir":
                guard phase.isEmpty else{ok(false);return}
                let panel=NSOpenPanel()
                panel.canChooseDirectories=true;panel.canChooseFiles=false;panel.canCreateDirectories=true
                panel.prompt=tr("Select Obsidian sync subfolder")
                panel.beginSheetModal(for:win){status in
                    guard status == .OK,let url=panel.url else{ok(false);return}
                    do{
                        try MarkdownInterop.validateSyncFolder(url)
                        try ZoteroBridge.saveSettings(root:self.root,patch:["obsidianSyncDir":url.resolvingSymlinksInPath().path])
                        ok(["dir":url.resolvingSymlinksInPath().path])
                    }catch{reply(nil,self.tr((error as? Issue)?.message ?? "Select a dedicated sync subfolder, not a vault root or managed archive folder."))}
                }
            case "obsidianSync":
                let saved=ZoteroBridge.loadSettings(root:root)
                let dirPath=(data["dir"] as? String).flatMap{$0.isEmpty ? nil:$0} ?? (saved["obsidianSyncDir"] ?? "")
                guard !dirPath.isEmpty else{throw Issue("Select a dedicated sync subfolder, not a vault root or managed archive folder.")}
                let dirURL=URL(fileURLWithPath:dirPath)
                let items=data["items"] as? [[String:Any]] ?? []
                let dryRun=data["dryRun"] as? Bool ?? true
                let bindings=try store.loadExternalBindings()
                io.async{
                    do{
                        let res=try MarkdownInterop.syncDirectory(dir:dirURL,items:items,bindings:bindings,dryRun:dryRun)
                        DispatchQueue.main.async{
                            do{
                                if !dryRun,let ub=res["updatedBindings"] as? [[String:Any]],!ub.isEmpty{
                                    try self.store.upsertExternalBindings(ub)
                                }
                                ok(res)
                            }catch{reply(nil,self.tr("Cannot synchronize the selected Markdown folder. Check folder permissions and try again."))}
                        }
                    }catch{
                        DispatchQueue.main.async{reply(nil,self.tr((error as? Issue)?.message ?? "Cannot synchronize the selected Markdown folder. Check folder permissions and try again."))}
                    }
                }
            case "pinAttachment":
                guard let extPath=data["externalPath"] as? String,!extPath.isEmpty else{throw Issue("External file not found. Check the Zotero storage folder.")}
                let srcURL=URL(fileURLWithPath:extPath).resolvingSymlinksInPath()
                let dir=try base()
                let copyError=tr(": Copy failed. Check the format, permissions and available disk space.")
                io.async{
                    let res=ingest([srcURL],dir,copyError)
                    DispatchQueue.main.async{
                        if let first=res.first,first["error"]==nil{
                            var out=first
                            out["storage_mode"]="managed"
                            ok(out)
                        }else{
                            reply(nil,(res.first?["error"] as? String) ?? self.tr("External file not found. Check the Zotero storage folder."))
                        }
                    }
                }
            case "openExternalLink":
                guard let rawURL=data["url"] as? String,
                      let u=URL(string:rawURL),
                      let scheme=u.scheme?.lowercased(),
                      ["zotero","obsidian"].contains(scheme) else{
                    throw Issue("Only zotero:// and obsidian:// links are allowed.")
                }
                guard phase.isEmpty else{ok(["allowed":true,"scheme":scheme]);return}
                ok(NSWorkspace.shared.open(u))
            case "root":guard phase.isEmpty else{throw Issue("Test mode")};ok(NSWorkspace.shared.open(root))
            case "reveal":
                let u=try file()
                guard phase.isEmpty,fm.fileExists(atPath:u.path) else{throw Issue("Copy not found. Import the original again.")}
                NSWorkspace.shared.activateFileViewerSelecting([u]);ok(true)
            case "findEntries":
                let q=String((data["q"] as? String ?? "").prefix(160))
                ok(try store.search(q))
            case "entryVersions":ok(try store.versions(data["id"] as? String ?? ""))
            case "indexPdf":
                let u=try file()
                let isExt = !((data["externalPath"] as? String) ?? "").isEmpty
                guard u.pathExtension.lowercased()=="pdf",let digest=data["digest"] as? String else{throw Issue("Select a PDF.")}
                let attId=(data["id"] as? String) ?? u.lastPathComponent
                io.async{
                    let hashOK=isExt ? true : ((try? transfer(u))==digest)
                    guard hashOK,let pdf=PDFDocument(url:u),!pdf.isLocked else{
                        DispatchQueue.main.async{reply(nil,"Cannot read PDF. Check the file or password.")};return
                    }
                    var pages=[String](),length=0
                    for i in 0..<min(pdf.pageCount,1500) {
                        let t=autoreleasepool{pdf.page(at:i)?.string ?? ""}
                        length+=t.utf8.count
                        if length>32_000_000{break}
                        pages.append(t.replacingOccurrences(of:"\u{0}",with:""))
                    }
                    let result=pages,total=pdf.pageCount
                    DispatchQueue.main.async{
                        do{
                            try self.store.index(result,attId,project)
                            reply(["total":total,"indexed":result.count,"text":result.filter{!$0.isEmpty}.count],nil)
                        }catch{reply(nil,"Index failed. Try again.")}
                    }
                }
            case "teachingText":
                func readMaterial(_ u:URL){
                    do{ok(try teachingText(u))}
                    catch{reply(nil,self.tr("Choose a nonempty DOCX, TXT or Markdown file up to 24 MiB."))}
                }
                if !phase.isEmpty{readMaterial(qa.appendingPathComponent("Samples/Interview.docx"));return}
                let panel=NSOpenPanel()
                panel.title=tr("Import teaching text")
                panel.allowedContentTypes=["docx","md","txt"].compactMap{UTType(filenameExtension:$0)}
                panel.beginSheetModal(for:win){value in if value == .OK,let url=panel.url{readMaterial(url)}else{ok(false)}}
            case "readBibliography":
                func readReferences(_ u:URL) {
                    guard ["json","bib","ris"].contains(u.pathExtension.lowercased()),
                          let n=try? u.resourceValues(forKeys:[.fileSizeKey]).fileSize,n<=8_000_000,
                          let text=try? String(contentsOf:u,encoding:.utf8) else{
                        reply(nil,self.tr("Choose a UTF-8 bibliography under 8 MB."));return
                    }
                    ok(["text":text,"ext":u.pathExtension.lowercased()])
                }
                if !phase.isEmpty{readReferences(qa.appendingPathComponent("test.bib"));return}
                let panel=NSOpenPanel()
                panel.title=tr("Import references")
                panel.allowedContentTypes=["json","bib","ris"].compactMap{UTType(filenameExtension:$0)}
                panel.beginSheetModal(for:win){value in if value == .OK,let u=panel.url{readReferences(u)}else{ok(false)}}
            case "import","attachPdf":
                let dir=try base()
                let copyError=tr(": Copy failed. Check the format, permissions and available disk space.")
                func copy(_ urls:[URL]){
                    self.io.async{
                        let result=ingest(urls,dir,copyError)
                        DispatchQueue.main.async{reply(result,nil)}
                    }
                }
                if !phase.isEmpty{
                    let dir=qa.appendingPathComponent("Samples")
                    copy(try fm.contentsOfDirectory(at:dir,includingPropertiesForKeys:nil).filter{op=="import" || $0.pathExtension=="pdf"}.sorted{$0.path<$1.path});return
                }
                let panel=NSOpenPanel()
                panel.title=self.tr(op=="import" ? "Import Sources":"Attach PDF");panel.allowsMultipleSelection=op=="import"
                panel.allowedContentTypes=op=="attachPdf" ? [.pdf] : kinds.keys.compactMap{UTType(filenameExtension:$0)}
                panel.beginSheetModal(for:win){value in if value == .OK{copy(panel.urls)}else{ok([])}}
            case "verify":
                guard let files=data["files"] as? [[String:String]] else{throw Issue("Invalid source list. Select the files again.")}
                let dir=try base()
                io.async{
                    let invalid=files.compactMap{f -> String? in
                        guard let id=f["id"],let url=try? asset(id,dir),let digest=f["digest"],(try? transfer(url))==digest else{return f["code"] ?? "?"}
                        return nil
                    }
                    DispatchQueue.main.async{reply(invalid,nil)}
                }
            case "preview":
                let u=try file(),page=data["page"] as? Int ?? 1
                io.async{
                    do{let result=try preview(u,page);DispatchQueue.main.async{reply(result,nil)}}
                    catch{DispatchQueue.main.async{reply(nil,self.tr("Cannot preview. Check the page number and file format, or open the copy in Finder."))}}
                }
            case "play":
                let u=try file()
                guard ["audio","video"].contains(kinds[u.pathExtension] ?? ""),fm.fileExists(atPath:u.path) else{throw Issue("Import a playable audio or video file.")}
                launchMedia(u,data["time"] as? Double ?? 0);ok(true)
            case "stop":movie?.close();player.player=nil;ok(true)
            case "export":
                guard let ext=data["ext"] as? String,["docx","md","txt","json","bib","ris","xlsx"].contains(ext),let bytes=Data(base64Encoded:data["body"] as? String ?? ""),!bytes.isEmpty else{throw Issue("Shorten the draft and try again.")}
                let format=DateFormatter();format.dateFormat="yyyyMMdd";format.timeZone=TimeZone(identifier:"Asia/Shanghai")
                let name=format.string(from:Date())+"-"+String((data["title"] as? String ?? tr("Draft")).filter{!"/:\n\r".contains($0)}.prefix(44))+"_V1.7.0."+ext
                if !phase.isEmpty{try bytes.write(to:qa.appendingPathComponent(name),options:.atomic);ok(true);return}
                let panel=NSSavePanel();panel.nameFieldStringValue=name;panel.allowedContentTypes=[UTType(filenameExtension:ext) ?? .data]
                panel.beginSheetModal(for:win){v in
                    guard v == .OK,let url=panel.url else{ok(false);return}
                    do{try bytes.write(to:url,options:.atomic);ok(true)}catch{reply(nil,self.tr("Export failed. Choose a writable folder."))}
                }
            case "snapshot" where !phase.isEmpty:
                guard let name=data["name"] as? String,["start","write","source","tools","small","library","catalog","cite","bib","kb","edit","zhlib","pdf","narrowlib","search","mixed","examplebib","chinese","bilingual","drop","result","review","dropSmall","reviewEN","protected","audit","tools151","notes","exports","reading","picker","compact","dense","readSmall","desk152","form152","notes152","linkPDF","edition153","versions153","zoom153","quote153","filter153","page153","draft153","short153","independent154","destination154","results154","repeat154","link154","write154","home154","courses16","lesson16","materials16","syllabus16","reuse16","newTerm16","teachSmall","teachEN","links16","export16","termSetup16","desk16","teachDark","teachPicker","reuseFlags161","mergeReview","mergeDone","protectedPDF","keepPDF","lessonPairs","safeTitle","cleanSample","home162","orphanNote","pairFix","vault","trash","archiveReview","dialogSave","copyDiff","transferReview","emergency","restored","restorePreview","overlap","interop170"].contains(name) else{throw Issue("Invalid screenshot name")}
                web.pageZoom=max(0.8,min(2,data["zoom"] as? Double ?? 1))
                win.setContentSize(NSSize(width:data["width"] as? Int ?? 1340,height:data["height"] as? Int ?? 800))
                DispatchQueue.main.asyncAfter(deadline:.now()+0.35){
                    let cfg=WKSnapshotConfiguration();cfg.snapshotWidth=NSNumber(value:self.web.frame.width/2)
                    self.web.takeSnapshot(with:cfg){image,_ in
                        guard let tif=image?.tiffRepresentation,let bmp=NSBitmapImageRep(data:tif),let png=bmp.representation(using:.png,properties:[:]),(try? png.write(to:self.qa.appendingPathComponent(name+".png"))) != nil else{reply(nil,self.tr("Screenshot failed"));return}
                        ok(true)
                    }
                }
            case "mediaTest" where !phase.isEmpty:
                guard let item=player.player?.currentItem else{throw Issue("No media")}
                ok(["ready":item.status == .readyToPlay,"time":player.player?.currentTime().seconds ?? 0])
            default:throw Issue("Unknown action. Reopen the workspace.")
            }
        }catch{reply(nil,tr((error as? Issue)?.message ?? "Check file permissions and available disk space, then try again."))}
    }

    #if VERIFY
    private func runMigrationSelfTest()throws->[String:Any]{
        // 1. Schema 2 -> 3 migration with backup, profile preservation, and LegacySim/Beta-15 + Independent-14 setup
        let simParent=try folder(qa.appendingPathComponent("LegacySim"))
        let betaDir=try folder(simParent.appendingPathComponent("Beta-15"))
        let db2Path=betaDir.appendingPathComponent("ConField.sqlite").path
        try? fm.removeItem(atPath:db2Path)
        var rawDB:OpaquePointer?
        guard sqlite3_open_v2(db2Path,&rawDB,SQLITE_OPEN_READWRITE|SQLITE_OPEN_CREATE,nil)==SQLITE_OK else{throw Issue("Test mode")}
        let entryID=UUID().uuidString,projID=UUID().uuidString,draftID=UUID().uuidString
        let setupSQL=[
            "CREATE TABLE preferences(id INTEGER PRIMARY KEY, body TEXT NOT NULL)",
            "CREATE TABLE projects(id TEXT PRIMARY KEY, body TEXT NOT NULL, ord INTEGER)",
            "CREATE TABLE drafts(id TEXT PRIMARY KEY, project TEXT REFERENCES projects(id), body TEXT NOT NULL, ord INTEGER)",
            "CREATE TABLE entries(id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, revision INTEGER NOT NULL)",
            "CREATE TABLE revisions(entry TEXT REFERENCES entries(id), n INTEGER, body TEXT NOT NULL, PRIMARY KEY(entry,n))",
            "CREATE TABLE links(project TEXT REFERENCES projects(id), entry TEXT REFERENCES entries(id), PRIMARY KEY(project,entry))",
            "CREATE TABLE attachments(id TEXT PRIMARY KEY, entry TEXT REFERENCES entries(id), digest TEXT NOT NULL, body TEXT NOT NULL)",
            "CREATE VIRTUAL TABLE search_index USING fts5(entry UNINDEXED, attachment UNINDEXED, page UNINDEXED, content, tokenize='unicode61')",
            "CREATE TABLE profile_fields(field_id TEXT PRIMARY KEY, value TEXT NOT NULL, provenance TEXT NOT NULL, confirmed_at INTEGER NOT NULL)",
            "INSERT INTO preferences VALUES(1,'{\"active\":\"\",\"schema\":\"confield15\",\"theme\":\"light\"}')",
            "INSERT INTO entries VALUES('\(entryID)','reference','Migrated V1.5 Book','{\"csl\":{\"id\":\"\(entryID)\",\"title\":\"Migrated V1.5 Book\",\"type\":\"book\"},\"files\":[],\"folder\":\"\",\"id\":\"\(entryID)\",\"kind\":\"reference\",\"related\":\"\",\"search\":\"Migrated V1.5 Book\",\"tags\":\"\",\"title\":\"Migrated V1.5 Book\",\"updated\":1700000000000}',1)",
            "INSERT INTO revisions VALUES('\(entryID)',1,'{\"id\":\"\(entryID)\",\"kind\":\"reference\",\"title\":\"Migrated V1.5 Book\"}')",
            "INSERT INTO projects VALUES('\(projID)','{\"favorites\":[],\"id\":\"\(projID)\",\"items\":[],\"name\":\"Legacy 1.5 Project\",\"templates\":[],\"updated\":1700000000000}',0)",
            "INSERT INTO drafts VALUES('\(draftID)','\(projID)','{\"cursor\":0,\"id\":\"\(draftID)\",\"ops\":[{\"insert\":\"Legacy draft body\\\\n\"}],\"question\":\"\",\"refs\":{},\"title\":\"Legacy Draft\",\"updated\":1700000000000,\"versions\":[]}',0)",
            "INSERT INTO links VALUES('\(projID)','\(entryID)')",
            "INSERT INTO profile_fields VALUES('teacher.name','Test Educator','manual',1700000000000)",
            "PRAGMA user_version=2"
        ]
        for s in setupSQL{guard sqlite3_exec(rawDB,s,nil,nil,nil)==SQLITE_OK else{sqlite3_close(rawDB);throw Issue("Test mode")}}
        sqlite3_close(rawDB)

        // Direct in-place upgrade check on a separate copy
        let directDir=try folder(qa.appendingPathComponent("MigrateDirect"))
        let directDB=directDir.appendingPathComponent("ConField.sqlite")
        try? fm.removeItem(at:directDB)
        try? fm.removeItem(at:directDir.appendingPathComponent("Backups"))
        try fm.copyItem(atPath:db2Path,toPath:directDB.path)
        let upgraded=try LibraryStore(directDir)
        let loadedJSON=try upgraded.load()
        let backupFiles=(try? fm.contentsOfDirectory(atPath:directDir.appendingPathComponent("Backups").path)) ?? []

        // Unsupported user_version=99 rejection check
        let futureDir=try folder(qa.appendingPathComponent("MigrateFuture"))
        let futurePath=futureDir.appendingPathComponent("ConField.sqlite").path
        try? fm.removeItem(atPath:futurePath)
        var fDB:OpaquePointer?
        guard sqlite3_open_v2(futurePath,&fDB,SQLITE_OPEN_READWRITE|SQLITE_OPEN_CREATE,nil)==SQLITE_OK else{throw Issue("Test mode")}
        _ = sqlite3_exec(fDB,"PRAGMA user_version=99",nil,nil,nil)
        sqlite3_close(fDB)
        var rejectedFuture=false
        do{_ = try LibraryStore(futureDir)}catch{
            rejectedFuture=((error as? Issue)?.message ?? "").contains("newer version")
        }

        // Also seed Independent-14/workspace.json for V1.4 import test
        let v14Dir=try folder(simParent.appendingPathComponent("Independent-14"))
        let p14=UUID().uuidString,d14=UUID().uuidString
        let v14JSON="{\"projects\":[{\"id\":\"\(p14)\",\"name\":\"Legacy 1.4 Fieldwork\",\"updated\":1690000000000,\"items\":[],\"docs\":[{\"id\":\"\(d14)\",\"title\":\"V1.4 Observation\",\"question\":\"\",\"ops\":[{\"insert\":\"From V1.4 workspace\\\\n\"}],\"refs\":{},\"versions\":[]}]}]}"
        try Data(v14JSON.utf8).write(to:v14Dir.appendingPathComponent("workspace.json"),options:.atomic)

        return [
            "upgradedSchema":loadedJSON.contains("\"schema\":\"confield16\""),
            "preservedEntry":loadedJSON.contains("Migrated V1.5 Book"),
            "preservedProfile":loadedJSON.contains("Test Educator"),
            "backupsCreated":backupFiles.filter{$0.hasSuffix(".sqlite")}.count,
            "rejectedFutureVersion":rejectedFuture
        ]
    }
    #endif
}

private func runV17SelfTest()throws->[String:Any]{
    let tmp=fm.temporaryDirectory.appendingPathComponent("ConField-SelfTest-\(UUID().uuidString)")
    defer{try? fm.removeItem(at:tmp)}
    let ws=try folder(tmp.appendingPathComponent("ws"))
    let store=try LibraryStore(ws)
    let pid=UUID().uuidString,did=UUID().uuidString,eid=UUID().uuidString
    let initial:[String:Any]=[
        "schema":"confield16","active":pid,"theme":"light","courses":[],
        "entries":[["id":eid,"kind":"reference","title":"SelfTest Book","tags":"v17","folder":"","body":"Initial note","search":"SelfTest Book","files":[],"updated":1700000000000,"csl":["id":eid,"type":"book","title":"SelfTest Book"]]],
        "projects":[["id":pid,"name":"SelfTest Project","items":[],"pins":[eid],"favorites":[],"templates":[],"updated":1700000000000,"docs":[["id":did,"title":"Draft 1","question":"","ops":[["insert":"Hello\n"]],"refs":[:],"cursor":0,"versions":[],"updated":1700000000000]]]]
    ]
    let raw=String(decoding:try JSONSerialization.data(withJSONObject:initial),as:UTF8.self)
    try store.save(raw)
    try store.patchDraft(projectId:pid,draft:["id":did,"title":"Draft 1 Patched","question":"","ops":[["insert":"Patched\n"]],"refs":[:],"cursor":0,"versions":[],"updated":1700000001000],updated:1700000001000)
    try store.upsertCompiledCard(["card_id":"CARD-SELF-1","domain":"research","card_type":"concept_card","title":"Test Concept","status":"verified","verification_tier":"T3","formal_state_boundary":"personal_working_note","body_md":"See [[CARD-MISSING]].","source_refs":[eid],"updated_at":1700000002000])
    try store.upsertPageOffsetReceipt(["attachment_id":"att-1","entry_id":eid,"edition_label":"2026 Ed","printed_page_offset":12,"sample_pdf_page":15,"sample_printed_page":"3","verified_at":1700000003000])
    // Modify entry to trigger drift detection
    _ = try store.upsertEntries([["id":eid,"kind":"reference","title":"SelfTest Book Revised","tags":"v17","folder":"","body":"Changed","search":"SelfTest Book Revised","files":[],"updated":1700000004000,"csl":["id":eid,"type":"book","title":"SelfTest Book Revised"]]])
    let drift=try store.checkCompiledCardDrift()
    // Obsidian anti-collision guard test
    let badRoot=try folder(tmp.appendingPathComponent("VaultRoot"))
    _ = try folder(badRoot.appendingPathComponent(".obsidian"))
    var blockedVaultRoot=false
    do{try MarkdownInterop.validateSyncFolder(badRoot)}catch{blockedVaultRoot=true}
    let badManaged=try folder(tmp.appendingPathComponent("10 工作"))
    var blockedManaged=false
    do{try MarkdownInterop.validateSyncFolder(badManaged)}catch{blockedManaged=true}
    let syncDir=try folder(tmp.appendingPathComponent("ConField-Sync"))
    let syncRes=try MarkdownInterop.syncDirectory(dir:syncDir,items:[["card_id":"CARD-SELF-1","domain":"research","card_type":"concept_card","title":"Test Concept","status":"verified","verification_tier":"T3","formal_state_boundary":"personal_working_note","body_md":"See [[CARD-MISSING]].","updated_at":1700000002000]],bindings:[],dryRun:false)
    let broken=(syncRes["brokenLinks"] as? [[String:String]])?.count ?? 0
    let loaded=try store.load()
    return [
        "ok":true,
        "schemaVersion":LibraryStore.format,
        "draftPatched":loaded.contains("Draft 1 Patched"),
        "driftDetected":drift.count==1,
        "blockedVaultRoot":blockedVaultRoot,
        "blockedManagedFolder":blockedManaged,
        "obsidianPushed":(syncRes["pushed"] as? Int) ?? 0,
        "brokenLinksDetected":broken
    ]
}
