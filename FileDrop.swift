import AppKit
import WebKit
import UniformTypeIdentifiers

/// Only Finder-provided file URLs enter the importer. Text and editor drags
/// remain WebKit's responsibility. Never allow a move operation.
@MainActor
final class FileDropView: WKWebView {
    var receive: (([URL]) -> Bool)?
    private var overFiles = false

    func registerFiles() {
        registerForDraggedTypes(Array(Set(registeredDraggedTypes + [.fileURL])))
    }
    func showDrop(_ visible: Bool) {
        guard visible != overFiles else { return }
        overFiles = visible
        evaluateJavaScript("window.fileHover?.(\(visible))")
    }
    private func fileDrag(_ sender: NSDraggingInfo) -> Bool {
        sender.draggingPasteboard.availableType(from: [.fileURL]) != nil
    }
    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        guard fileDrag(sender) else { return super.draggingEntered(sender) }
        let allowed = sender.draggingSourceOperationMask.contains(.copy)
        showDrop(allowed)
        return allowed ? .copy : []
    }
    override func draggingUpdated(_ sender: NSDraggingInfo) -> NSDragOperation {
        guard fileDrag(sender) else { return super.draggingUpdated(sender) }
        return sender.draggingSourceOperationMask.contains(.copy) ? .copy : []
    }
    override func draggingExited(_ sender: NSDraggingInfo?) {
        if overFiles { showDrop(false) } else { super.draggingExited(sender) }
    }
    override func prepareForDragOperation(_ sender: NSDraggingInfo) -> Bool {
        fileDrag(sender) ? sender.draggingSourceOperationMask.contains(.copy) && receive != nil : super.prepareForDragOperation(sender)
    }
    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        guard fileDrag(sender) else { return super.performDragOperation(sender) }
        showDrop(false)
        return sender.draggingSourceOperationMask.contains(.copy) && acceptFiles(sender.draggingPasteboard)
    }
    func acceptFiles(_ board: NSPasteboard) -> Bool {
        let options: [NSPasteboard.ReadingOptionKey: Any] = [.urlReadingFileURLsOnly: true]
        guard let urls = board.readObjects(forClasses: [NSURL.self], options: options) as? [URL],
              !urls.isEmpty else { return false }
        return receive?(urls) ?? false
    }
    override func concludeDragOperation(_ sender: NSDraggingInfo?) {
        showDrop(false)
        if let sender, !fileDrag(sender) { super.concludeDragOperation(sender) }
    }
}

let bibliographyTypes = ["bib","ris","json"]

// This short-lived capability binds each row to the file the user supplied.
// Neither absolute paths nor user-supplied destination paths cross the bridge.
@MainActor
final class ImportBatch {
    let token = UUID().uuidString
    let urls: [URL]
    var staged: [URL] = []
    var copying = false
    var used = Set<Int>()

    init(_ urls: [URL]) { self.urls = urls }
    static func issue(_ u: URL) -> String? {
        let ext = u.pathExtension.lowercased()
        guard u.isFileURL, !u.lastPathComponent.hasPrefix("."),
              let v = try? u.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.isAliasFileKey,.fileSizeKey]),
              v.isRegularFile == true, v.isSymbolicLink != true, v.isAliasFile != true else { return "file" }
        guard let n = v.fileSize, n > 0 else { return "empty" }
        if bibliographyTypes.contains(ext) { return n > 8_000_000 ? "large" : nil }
        return kinds[ext] == nil ? "format" : nil
    }
    func manifest() -> [[String:Any]] {
        var seen = Set<String>()
        return urls.enumerated().map { index, u in
            let ext = u.pathExtension.lowercased()
            let reason = seen.insert(u.standardizedFileURL.path).inserted ? Self.issue(u) : "repeat"
            return ["index":index,"name":u.lastPathComponent,"ext":ext,"error":reason ?? "",
                    "kind":kinds[ext] ?? "bib","size":(try? u.resourceValues(forKeys:[.fileSizeKey]).fileSize) ?? 0]
        }
    }
    func take(_ index: Int, bibliography: Bool) throws -> URL {
        guard urls.indices.contains(index), !copying, !used.contains(index),
              Self.issue(urls[index]) == nil,
              bibliographyTypes.contains(urls[index].pathExtension.lowercased()) == bibliography
        else { throw Issue("File unavailable. Select the files again.") }
        used.insert(index)
        return urls[index]
    }
    func discard() {
        // Only UUID-named copies created by this uncommitted batch are removed.
        for u in staged { try? fm.removeItem(at:u) }
        staged.removeAll()
    }
}

extension ConField {
    func receiveFiles(_ urls:[URL],localPDFName:String?=nil) -> Bool {
        guard ready, !workspaceBlocked, !closing, !transferActive, batch == nil, !urls.isEmpty else { return false }
        guard urls.count <= 100 else {
            web.evaluateJavaScript("dropLimit()")
            return false
        }
        let current = ImportBatch(urls)
        batch = current
        var manifest=current.manifest()
        if let title=localPDFName {manifest[0]["name"]=title;manifest[0]["fromProject"]=true}
        web.callAsyncJavaScript("return await reviewFiles(token, rows)",arguments:["token":current.token,"rows":manifest],in:nil,in:.page){[weak self] result in
            if case .success(let accepted) = result, accepted as? Bool == true { return }
            if self?.batch === current && !current.copying {
                current.discard()
                self?.batch = nil
            }
        }
        return true
    }
    func chooseFiles(){
        guard ready, batch == nil, phase.isEmpty else{return}
        let panel=NSOpenPanel()
        panel.title=tr("Import Sources")
        panel.allowsMultipleSelection=true
        panel.allowedContentTypes=(Array(kinds.keys)+bibliographyTypes).compactMap{UTType(filenameExtension:$0)}
        panel.beginSheetModal(for:win){[weak self] response in
            if response == .OK { _ = self?.receiveFiles(panel.urls) }
        }
    }
    func batchMessage(_ data:[String:Any],_ op:String,reply:@escaping(Any?,String?)->Void)throws{
        guard let job=batch,job.token==data["token"] as? String,!job.copying else{throw Issue("File unavailable. Select the files again.")}
        let index=data["index"] as? Int ?? -1
        switch op {
        case "batchCancel":
            job.discard();batch=nil;reply(true,nil)
        case "batchCommit":
            #if VERIFY
            if rejectBatchForTest {rejectBatchForTest=false;throw Issue("Test-only save failure")}
            #endif
            try workspaceSave(data["raw"] as? String ?? "")
            job.staged.removeAll();batch=nil;reply(true,nil)
        case "batchTeaching":
            let u=try job.take(index,bibliography:false)
            reply(try teachingText(u),nil)
        case "batchRead":
            let u=try job.take(index,bibliography:true)
            guard let raw=try? String(contentsOf:u,encoding:.utf8),raw.utf8.count<=8_000_000 else{throw Issue("Choose a UTF-8 bibliography under 8 MB.")}
            reply(raw,nil)
        case "batchCopy":
            let u=try job.take(index,bibliography:false)
            let dir=try sourceDirectory(data["project"] as? String ?? "")
            let known=Set(data["known"] as? [String] ?? [])
            let msg=tr(": Copy failed. Check the format, permissions and available disk space.")
            job.copying=true
            io.async{
                let row=ingest([u],dir,msg)[0]
                DispatchQueue.main.async{
                    job.copying=false
                    if let key=row["id"] as? String,let dest=try? asset(key,dir) {
                        if self.batch !== job || known.contains(row["digest"] as? String ?? "") {
                            try? fm.removeItem(at:dest)
                            reply(["duplicate":true],nil);return
                        }
                        job.staged.append(dest)
                    }
                    reply(row,nil)
                }
            }
        default:throw Issue("Unknown action. Reopen the workspace.")
        }
    }
}
