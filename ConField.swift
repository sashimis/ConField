import AppKit
import WebKit
import PDFKit
import AVKit
import UniformTypeIdentifiers
import CryptoKit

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
    guard name.range(of:#"^[A-F0-9-]{36}\.[a-z0-9]+$"#,options:.regularExpression) != nil, kinds[(name as NSString).pathExtension] != nil else{throw Issue("材料编号无效，请重新导入。")}
    let url=base.appendingPathComponent(name)
    guard url.path==url.resolvingSymlinksInPath().path else{throw Issue("材料链接已变更，请重新导入。")}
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
func ingest(_ urls:[URL],_ base:URL)->[[String:Any]]{
    return urls.map{ u in
        do{
            let ext=u.pathExtension.lowercased()
            guard let kind=kinds[ext],try u.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile==true else{throw Issue("请选择受支持的本地文件。")}
            let size=try u.resourceValues(forKeys:[.fileSizeKey]).fileSize ?? 0
            guard size>0 else{throw Issue("文件为空，请检查原件。")}
            let id=UUID().uuidString+"."+ext
            let target=try asset(id,base)
            let output=try FileHandle(forWritingTo:try create(target))
            let digest:String
            do{
                digest=try transfer(u,into:output)
                try output.synchronize();try output.close()
                guard try target.resourceValues(forKeys:[.fileSizeKey]).fileSize==size else{throw Issue("文件大小变动，请重试。")}
            }catch{try? output.close();try? fm.removeItem(at:target);throw error}
            return ["name":u.lastPathComponent,"id":id,"kind":kind,"size":size,"digest":digest]
        }catch{return ["error":u.lastPathComponent+"：未复制，请检查格式、权限和磁盘空间后重试。"]}
    }
}
func create(_ url:URL)throws->URL{
    try Data().write(to:url,options:.withoutOverwriting)
    try fm.setAttributes([.posixPermissions:0o600],ofItemAtPath:url.path)
    return url
}
func preview(_ url:URL,_ p:Int)throws->[String:Any]{
    let ext=url.pathExtension
    guard let kind=kinds[ext],let size=try url.resourceValues(forKeys:[.fileSizeKey]).fileSize else{throw Issue("找不到副本，请重新导入原件。")}
    if kind=="pdf" || kind=="image" {
        let image:NSImage
        var total=1
        if kind=="pdf"{
            guard let pdf=PDFDocument(url:url),!pdf.isLocked,let page=pdf.page(at:p-1) else{throw Issue("无法打开该页，请核对 PDF 页数或加密状态。")}
            total=pdf.pageCount
            image=page.thumbnail(of:NSSize(width:1550,height:2100),for:.cropBox)
        }else{
            guard let source=CGImageSourceCreateWithURL(url as CFURL,nil),
            let cg=CGImageSourceCreateThumbnailAtIndex(source,0,[kCGImageSourceCreateThumbnailWithTransform:true,kCGImageSourceThumbnailMaxPixelSize:1800,kCGImageSourceCreateThumbnailFromImageAlways:true] as CFDictionary) else{throw Issue("图片无法预览，请换成 PNG 或 JPEG。")}
            image=NSImage(cgImage:cg,size:.zero)
        }
        guard let data=image.tiffRepresentation,let jpg=NSBitmapImageRep(data:data)?.representation(using:.jpeg,properties:[.compressionFactor:0.9]) else{throw Issue("无法绘制，请查看副本。")}
        return ["data":jpg.base64EncodedString(),"total":total]
    }
    guard size<=24*1024*1024 else{throw Issue("超过 24 MB 预览上限。请在访达查看副本，或拆分后再导入。")}
    return ["data":try Data(contentsOf:url).base64EncodedString()]
}

@main @MainActor
final class ConField:NSObject, NSApplicationDelegate,NSWindowDelegate,WKScriptMessageHandlerWithReply,WKNavigationDelegate {
    var win:NSWindow!
    var web:WKWebView!
    var movie:NSPanel?
    let player=AVPlayerView()
    var root:URL!
    var lockFD:Int32 = -1
    var closing=false
    var ready=false
    var dirty=false
    var phase=""
    let qa=Bundle.main.bundleURL.deletingLastPathComponent().appendingPathComponent("qa")
    let io=DispatchQueue(label:"local.confield.materials")
    var previewFile:URL {Bundle.main.url(forResource:"desk",withExtension:"html")!}
    var state:URL {root.appendingPathComponent("workspace.json")}
    var lastBackup=Date.distantPast
    static func main(){
        let app=NSApplication.shared,delegate=ConField()
        app.delegate=delegate
        app.setActivationPolicy(.regular)
        withExtendedLifetime(delegate){app.run()}
    }
    func applicationDidFinishLaunching(_ n:Notification){
#if VERIFY
        let args=CommandLine.arguments
        if args.count==3 && args[1]=="--confield-test" {
            guard ["first","reopen"].contains(args[2]) else{exit(6)}
            phase=args[2]
        }
#endif
        do{
            if phase.isEmpty{
                root=try folder(fm.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:true).appendingPathComponent("ConField/Independent-14"))
            }else{
                root=try folder(qa.appendingPathComponent("模拟用户"))
                DispatchQueue.main.asyncAfter(deadline:.now()+50){exit(7)}
            }
            root=root.resolvingSymlinksInPath()
            lockFD=open(root.appendingPathComponent("active.lock").path,O_RDWR|O_CREAT,0o600)
            guard lockFD>=0,flock(lockFD,LOCK_EX|LOCK_NB)==0 else{throw Issue("无法独占工作区。请关闭其他闻见 ConField 窗口并检查文件夹权限。")}
        }catch{if !phase.isEmpty{print(error);exit(2)};NSAlert(error:error).runModal();exit(1)}
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addScriptMessageHandler(self,contentWorld:.page,name:"desk")
        web=WKWebView(frame:.zero,configuration:config)
        web.navigationDelegate=self
        let size=NSScreen.main?.visibleFrame.size ?? NSSize(width:1366,height:820)
        win=NSWindow(contentRect:NSRect(x:0,y:0,width:min(size.width-40,1400),height:min(size.height-90,880)),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        win.isReleasedWhenClosed=false;win.title="闻见 ConField  ·  独立科研工作台    V1.4";win.minSize=NSSize(width:720,height:510)
        win.contentView=web;win.delegate=self;win.center()
        let bar=NSMenu()
        func menu(_ name:String,_ entries:[(String,String,String)]){
            let item=bar.addItem(withTitle:name,action:nil,keyEquivalent:"")
            let m=NSMenu(title:name);item.submenu=m
            for (label,selector,key) in entries{
                let a=m.addItem(withTitle:label,action:Selector(selector),keyEquivalent:key)
                if selector=="action:" {a.target=self}
            }
        }
        menu("闻见 ConField",[("关于闻见 ConField","orderFrontStandardAboutPanel:",""),("隐藏闻见 ConField","hide:","h"),("退出闻见 ConField","terminate:","q")])
        menu("文件",[("新建项目","action:","N"),("新建文稿","action:","n"),("导入材料","action:","i"),("保存版本","action:","s"),("导出","action:","e"),("关闭","performClose:","w")])
        menu("编辑",[("撤销","undo:","z"),("重做","redo:","Z"),("剪切","cut:","x"),("复制","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")])
        menu("视图",[("放大","action:","="),("缩小","action:","-"),("实际大小","action:","0")])
        NSApp.mainMenu=bar
        if phase.isEmpty{win.makeKeyAndOrderFront(nil);NSApp.activate(ignoringOtherApps:true)}
        web.loadFileURL(previewFile,allowingReadAccessTo:previewFile)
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
        if !ready && !dirty{return .terminateNow}
        if closing{return .terminateLater}
        closing=true
        web.callAsyncJavaScript("return await leave()",arguments:[:],in:nil,in:.page){r in
            self.closing=false
            if case .success(let value)=r,value as? Bool==true{sender.reply(toApplicationShouldTerminate:true);return}
            let a=NSAlert();a.messageText="未能确认保存";a.informativeText="请返回文稿重试或导出。直接退出会丢失未保存的修改。"
            a.addButton(withTitle:"返回文稿");a.addButton(withTitle:"放弃修改并退出")
            sender.reply(toApplicationShouldTerminate:a.runModal() == .alertSecondButtonReturn)
        }
        return .terminateLater
    }
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView){
        ready=false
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
        panel.title="闻见 ConField · "+(video ? "视频":"录音")
        let media=AVPlayer(url:u)
        player.player=media;player.controlsStyle=video ? .floating:.inline
        media.seek(to:CMTime(seconds:seconds,preferredTimescale:600),toleranceBefore:.zero,toleranceAfter:.zero)
        let mark=NSButton(title:"用当前时间定位",target:self,action:#selector(stamp))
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
        let data=Data(raw.utf8)
        guard data.count<48_000_000,let obj=try JSONSerialization.jsonObject(with:data) as? [String:Any],obj["schema"] as? String=="confield14",obj["projects"] is [Any] else{throw Issue("保存失败。请先导出文稿，缩减过长的笔记后重试。")}
        let backup=root.appendingPathComponent("previous.json")
        if fm.fileExists(atPath:state.path),Date().timeIntervalSince(lastBackup)>120{
            let old=try Data(contentsOf:state)
            if (try? JSONSerialization.jsonObject(with:old)) != nil{try old.write(to:backup,options:.atomic)}
            lastBackup=Date()
        }
        try data.write(to:state,options:.atomic)
        dirty=false
    }
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage,replyHandler reply:@escaping(Any?,String?)->Void){
        guard message.frameInfo.isMainFrame,let data=message.body as? [String:Any],let op=data["op"] as? String else{reply(nil,"请重新打开闻见 ConField。");return}
        func ok(_ v:Any){reply(v,nil)}
        do{
            let project=data["project"] as? String ?? ""
            func base()throws->URL{
                guard UUID(uuidString:project) != nil else{throw Issue("请先选择项目。")}
                return try folder(root.appendingPathComponent("材料/"+project)).resolvingSymlinksInPath()
            }
            func file()throws->URL{try asset(data["id"] as? String ?? "",base())}
            switch op{
            case "load":
                if !fm.fileExists(atPath:state.path){ok("");return}
                ok(try String(contentsOf:state,encoding:.utf8))
            case "backup":
                let prior=try String(contentsOf:root.appendingPathComponent("previous.json"),encoding:.utf8)
                if fm.fileExists(atPath:state.path){
                    try fm.copyItem(at:state,to:root.appendingPathComponent("recovery-"+UUID().uuidString+".json"))
                }
                lastBackup=Date()
                ok(prior)
            case "ready":ready=true;ok(true)
            case "dirty":dirty=true;ok(true)
            case "save":try workspaceSave(data["raw"] as? String ?? "");ok(true)
            case "root":guard phase.isEmpty else{throw Issue("测试模式")};ok(NSWorkspace.shared.open(root))
            case "reveal":
                let u=try file()
                guard phase.isEmpty,fm.fileExists(atPath:u.path) else{throw Issue("找不到副本，请从原件重新导入。")}
                NSWorkspace.shared.activateFileViewerSelecting([u]);ok(true)
            case "import":
                let dir=try base()
                func copy(_ urls:[URL]){
                    self.io.async{
                        let result=ingest(urls,dir)
                        DispatchQueue.main.async{reply(result,nil)}
                    }
                }
                if !phase.isEmpty{
                    let dir=qa.appendingPathComponent("样例")
                    copy(try fm.contentsOfDirectory(at:dir,includingPropertiesForKeys:nil).sorted{$0.path<$1.path});return
                }
                let panel=NSOpenPanel()
                panel.title="导入材料 · 保留原件";panel.allowsMultipleSelection=true
                panel.allowedContentTypes=kinds.keys.compactMap{UTType(filenameExtension:$0)}
                panel.beginSheetModal(for:win){value in if value == .OK{copy(panel.urls)}else{ok([])}}
            case "verify":
                guard let files=data["files"] as? [[String:String]] else{throw Issue("材料清单无效，请重新选择材料。")}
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
                    catch{DispatchQueue.main.async{reply(nil,"无法预览，请核对页码、文件格式或在访达查看副本。")}}
                }
            case "play":
                let u=try file()
                guard ["audio","video"].contains(kinds[u.pathExtension] ?? ""),fm.fileExists(atPath:u.path) else{throw Issue("请重新导入可播放的文件。")}
                launchMedia(u,data["time"] as? Double ?? 0);ok(true)
            case "stop":movie?.close();player.player=nil;ok(true)
            case "export":
                guard let ext=data["ext"] as? String,["docx","md","txt"].contains(ext),let bytes=Data(base64Encoded:data["body"] as? String ?? ""),!bytes.isEmpty else{throw Issue("请缩短文稿后重试。")}
                let format=DateFormatter();format.dateFormat="yyyyMMdd";format.timeZone=TimeZone(identifier:"Asia/Shanghai")
                let name="【"+format.string(from:Date())+"】"+String((data["title"] as? String ?? "文稿").filter{!"/:\n\r".contains($0)}.prefix(44))+"_V1.4."+ext
                if !phase.isEmpty{try bytes.write(to:qa.appendingPathComponent(name),options:.atomic);ok(true);return}
                let panel=NSSavePanel();panel.nameFieldStringValue=name;panel.allowedContentTypes=[UTType(filenameExtension:ext) ?? .data]
                panel.beginSheetModal(for:win){v in
                    guard v == .OK,let url=panel.url else{ok(false);return}
                    do{try bytes.write(to:url,options:.atomic);ok(true)}catch{reply(nil,"无法导出，请选择其他可写文件夹。")}
                }
            case "snapshot" where !phase.isEmpty:
                guard let name=data["name"] as? String,["start","write","source","tools","small","library"].contains(name) else{throw Issue("截图名错误")}
                win.setContentSize(NSSize(width:data["width"] as? Int ?? 1340,height:800))
                DispatchQueue.main.asyncAfter(deadline:.now()+0.35){
                    let cfg=WKSnapshotConfiguration();cfg.snapshotWidth=NSNumber(value:self.web.frame.width/2)
                    self.web.takeSnapshot(with:cfg){image,_ in
                        guard let tif=image?.tiffRepresentation,let bmp=NSBitmapImageRep(data:tif),let png=bmp.representation(using:.png,properties:[:]),(try? png.write(to:self.qa.appendingPathComponent(name+".png"))) != nil else{reply(nil,"截图失败");return}
                        ok(true)
                    }
                }
            case "mediaTest" where !phase.isEmpty:
                guard let item=player.player?.currentItem else{throw Issue("无媒体")}
                ok(["ready":item.status == .readyToPlay,"time":player.player?.currentTime().seconds ?? 0])
            default:throw Issue("未知操作，请重新打开工作台。")
            }
        }catch{reply(nil,(error as? Issue)?.message ?? "请检查材料副本和工作区的读写权限，释放空间后重试。")}
    }
}
