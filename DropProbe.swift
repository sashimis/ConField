#if VERIFY
import AppKit

// Use a private pasteboard with synthetic file URLs, never the user's clipboard.
@MainActor
final class DropProbe:NSObject, NSDraggingInfo {
    let draggingPasteboard = NSPasteboard.withUniqueName()
    let draggingSourceOperationMask:NSDragOperation = .copy
    var draggingDestinationWindow:NSWindow?
    var draggingLocation=NSPoint(x:260,y:250)
    var draggedImageLocation=NSPoint.zero
    nonisolated var draggedImage:NSImage? {nil}
    var draggingSource:Any? {nil}
    var draggingSequenceNumber=1
    var draggingFormation:NSDraggingFormation = .none
    var animatesToDestination=false
    var numberOfValidItemsForDrop=0
    var springLoadingHighlight:NSSpringLoadingHighlight = .none
    func resetSpringLoading(){}
    func slideDraggedImage(to screenPoint:NSPoint){}
    nonisolated override func namesOfPromisedFilesDropped(atDestination dropDestination:URL)->[String]?{nil}
    func enumerateDraggingItems(options:NSDraggingItemEnumerationOptions = [],for view:NSView?,classes:[AnyClass],searchOptions:[NSPasteboard.ReadingOptionKey:Any] = [:],using block:(NSDraggingItem,Int,UnsafeMutablePointer<ObjCBool>)->Void){}
    func run(_ urls:[URL],_ web:FileDropView)->Bool{
        draggingDestinationWindow=web.window
        defer{draggingPasteboard.releaseGlobally()}
        guard draggingPasteboard.writeObjects(urls.map{$0 as NSURL}),
              web.registeredDraggedTypes.contains(.fileURL) else{return false}
        var view=web.hitTest(draggingLocation)
        while let candidate=view, candidate !== web {
            if candidate.registeredDraggedTypes.contains(.fileURL){print("Nested file receiver",type(of:candidate));return false}
            view=candidate.superview
        }
        guard view===web,web.draggingEntered(self)==[.copy],
              web.draggingUpdated(self)==[.copy],web.prepareForDragOperation(self) else{return false}
        let result=web.performDragOperation(self);web.concludeDragOperation(self)
        return result
    }
}
#endif
